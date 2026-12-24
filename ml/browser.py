"""Train the on-device geographic classifier from the local image archive.

Run from the root with the MobileNetV3 Small V1 weights in output/mobile.pth.
The test groups never enter head training, standardisation or temperature fitting.
"""
from pathlib import Path
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import torch
from torch import nn
from torchvision.models import mobilenet_v3_small
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'output'
PUBLIC = ROOT / 'site/public'
SIZE = 160
SHA = '047dcff4addef86ea5bc2eff13c9614dc11f47ab1160d0a71a25e7db994f4e1f'


def pixels(name):
    with Image.open(ROOT / 'data/train' / name) as im:
        im.draft('RGB', (SIZE, SIZE))
        im = ImageOps.exif_transpose(im).convert('RGB')
        return np.asarray(ImageOps.fit(im, (SIZE, SIZE), Image.Resampling.BILINEAR))


class Features(nn.Module):
    def __init__(self):
        super().__init__()
        weights = OUT / 'mobile.pth'
        assert hashlib.sha256(weights.read_bytes()).hexdigest() == SHA
        net = mobilenet_v3_small()
        net.load_state_dict(torch.load(weights, map_location='cpu', weights_only=True))
        self.layers = net.features
        for key, values in [('mean',[.485,.456,.406]), ('std',[.229,.224,.225])]:
            self.register_buffer(key, torch.tensor(values).reshape(1,3,1,1))

    def forward(self, x):
        x = (x.permute(0,3,1,2).float()/255 - self.mean)/self.std
        return self.layers(x).mean((2,3))


@torch.no_grad()
def extract(rows, net):
    cache = OUT / 'mobile-features.npy'
    source = hashlib.sha256((ROOT/'data/train_index.json').read_bytes()).hexdigest()
    marker = OUT / 'mobile-source.txt'
    if cache.exists() and marker.exists() and marker.read_text() == source:
        return torch.from_numpy(np.load(cache))
    device = 'mps' if torch.backends.mps.is_available() else 'cpu'
    net.to(device)
    parts = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        for i in range(0, len(rows), 64):
            x = np.stack(list(pool.map(pixels, [r['file'] for r in rows[i:i+64]])))
            parts.append(net(torch.from_numpy(x).to(device)).cpu())
            if i % 1024 == 0:
                print('Encoded', i, flush=True)
    net.cpu()
    features = torch.cat(parts)
    np.save(cache, features.numpy())
    marker.write_text(source)
    return features


def unit(ll):
    lat, lon = np.radians(ll).T
    return np.stack([np.cos(lat)*np.cos(lon), np.cos(lat)*np.sin(lon), np.sin(lat)], 1)


def classifier():
    return nn.Sequential(nn.Dropout(.25), nn.Linear(576,384), nn.GELU(), nn.Dropout(.4), nn.Linear(384,48))


def fit(rows, features):
    # Split by capture area before deriving geographic cells or fitting weights.
    group = np.array([int(hashlib.sha256(json.dumps(r['seed']).encode()).hexdigest()[:8],16)%10 for r in rows])
    train, cal, test = [torch.from_numpy(mask) for mask in (group<8,group==8,group==9)]
    coords = np.array([[r['lat'], r['lon']] for r in rows])
    vectors = torch.tensor(unit(coords), dtype=torch.float32)
    locations = vectors[train]
    centers = locations[torch.randperm(len(locations))[:48]]
    for _ in range(32):
        ids = (locations @ centers.T).argmax(1)
        centers = nn.functional.normalize(torch.zeros_like(centers).index_add_(0, ids, locations))
    labels = (vectors @ centers.T).argmax(1)
    mean, scale = features[train].mean(0), features[train].std(0).clamp_min(.03)
    x = (features-mean)/scale
    head = classifier()
    opt = torch.optim.AdamW(head.parameters(), lr=.002)
    best = float('inf')
    indices = train.nonzero().flatten()
    for epoch in range(24):
        head.train()
        for batch in indices[torch.randperm(len(indices))].split(512):
            loss = nn.functional.cross_entropy(head(x[batch]), labels[batch])
            opt.zero_grad()
            loss.backward()
            opt.step()
        head.eval()
        with torch.no_grad():
            score = nn.functional.cross_entropy(head(x[cal]),labels[cal]).item()
            if score < best:
                best, chosen = score, epoch
                saved = {k:v.clone() for k,v in head.state_dict().items()}
            elif epoch-chosen >= 4:
                break
    head.load_state_dict(saved)
    logits = head(x).detach()
    temps = np.linspace(.5, 4, 141)
    temperature = float(min(temps,key=lambda t:nn.functional.cross_entropy(logits[cal]/t,labels[cal]).item()))
    prob = (logits/temperature).softmax(1)
    conf, pick = prob.max(1)
    hits = pick==labels
    # Maximise coverage while requiring at least 100 calibration cases and 60% accuracy.
    cutoff = 1.
    for threshold in np.arange(.2,.91,.01):
        kept = cal & (conf>=threshold)
        if kept.sum()>=100 and hits[kept].float().mean()>=.60:
            cutoff = round(float(threshold),2)
            break
    print('Calibration NLL',best, 'accuracy',float(hits[cal].float().mean()),'coverage',int((cal & (conf>=cutoff)).sum()))
    kept = test & (conf>=cutoff)
    distance = 6371*torch.acos((centers[pick]*vectors).sum(1).clamp(-1,1))
    metrics = dict(train=int(train.sum()),calibration=int(cal.sum()),test=int(test.sum()),
                   accuracy=hits[test].float().mean().item(), majority=(labels[test]==labels[train].mode().values).float().mean().item(),
                   median_km=float(distance[test].median()), accepted=int(kept.sum()),
                   accepted_accuracy=float(hits[kept].float().mean()) if kept.any() else None,
                   accepted_median_km=float(distance[kept].median()) if kept.any() else None,
                   cutoff=cutoff,temperature=temperature,epoch=chosen+1)
    print(metrics)
    cells=[]
    for i, (a,b,c) in enumerate(centers.tolist()):
        lat,lon = np.degrees([np.arctan2(c,np.hypot(a,b)),np.arctan2(b,a)])
        cells.append([round(float(lat),4),round(float(lon),4)])
    (PUBLIC/'regions.json').write_text(json.dumps(dict(cells=cells,metrics=metrics),indent=2)+'\n')
    layer = head[1]
    with torch.no_grad():
        layer.weight.div_(scale)
        layer.bias.sub_(layer.weight @ mean)
        head[-1].weight.div_(temperature)
        head[-1].bias.div_(temperature)
    torch.save(head.state_dict(), OUT/'mobile-head.pt')


def export(net):
    head = classifier()
    head.load_state_dict(torch.load(OUT/'mobile-head.pt',weights_only=True))
    model = nn.Sequential(net,head,nn.Softmax(1)).eval()
    example = torch.zeros(1,SIZE,SIZE,3,dtype=torch.uint8)
    torch.onnx.export(model,example,str(PUBLIC/'atlas.onnx'),input_names=['pixels'],
                      output_names=['regions'],opset_version=17,dynamo=False)


if __name__ == '__main__':
    import sys
    torch.set_num_threads(3)
    torch.manual_seed(921)
    net = Features().eval()
    if '--export' in sys.argv:
        export(net)
    else:
        rows = json.loads((ROOT/'data/train_index.json').read_text())
        fit(rows, extract(rows, net))
