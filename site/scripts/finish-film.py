"""Relight the native Blender passes in camera space. Preserve the 24 fps screen track."""
from pathlib import Path
from subprocess import Popen, PIPE, run
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

site = Path(__file__).resolve().parents[1]
base = site/'media/continuous/exterior-rebuild-1'
room = site/'media/continuous/exterior-rebuild-room'
out = site.parent/'output'
approach = json.loads((base/'camera.json').read_text())
inside = json.loads((room/'camera.json').read_text())
for key in ['position','rotation']:
    assert np.allclose(approach[-1][key], inside[0]['camera' if key=='position' else key])
w,h = 1280,720
f = w*inside[0]['lens_mm']/36
y,x = np.mgrid[-1:1:720j,-1:1:1280j].astype('f')
vignette = 1-.085*(x*x+y*y)
rng = np.random.default_rng(123)


def finish(im, pose, i):
    a,b,c = pose.get('position',pose.get('camera'))
    rx,ry,rz = pose['rotation']
    sx,cx,sy,cy,sz,cz = np.sin(rx),np.cos(rx),np.sin(ry),np.cos(ry),np.sin(rz),np.cos(rz)
    basis = np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]]) @ np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]]) @ np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
    def project(vertices):
        u,v,z = ((np.array(vertices)-[a,b,c]) @ basis).T
        return list(zip(w/2-f*u/z,h/2+f*v/z))
    def mask(vertices,blur):
        plane = Image.new('L',im.size)
        ImageDraw.Draw(plane).polygon(project(vertices),255)
        return np.asarray(plane.filter(ImageFilter.GaussianBlur(blur)),dtype='f')/255
    def rect(l,r,d,t,depth,blur=2):
        return mask([(l,depth,d),(r,depth,d),(r,depth,t),(l,depth,t)],blur)

    rgb = np.asarray(im,dtype='f')/255
    # Skylight, lens falloff and a slower exposure adaptation past the sill.
    enter = np.clip((i-19)/51,0,1)
    enter = enter**2*(3-2*enter)
    amount = min(1,(i+97)/40)
    weight = 1 + amount*(vignette-1)
    if -40<i<48 and b<-.52:
        # Raking shadows from neighbouring masonry and the projecting lintel.
        start = min(1,(40+i)/10)
        shadow = mask([(-14,-.5,-4),(14,-.5,-4),(14,-.5,-1),(-14,-.5,11)],30)
        aperture = rect(-.686,.686,1.02,2.88,-.46,3)
        weight *= 1-start*.27*shadow*(1-aperture)
        if i>=-25:
            weight *= 1-.23*rect(-.79,.87,2.77,2.885,-.48,4)
            weight *= 1-.24*rect(-.8,.91,.72,.905,-.48,6)
            glass = rect(-.67,.67,2.29,2.825,-.365,1)
            for p in [-.23,.23]:
                glass *= 1-rect(p-.018,p+.018,2.28,2.83,-.38,1)
            glass *= 1-rect(-.68,.68,2.557,2.583,-.38,1)
            rgb += glass[:,:,None]*((np.minimum(rgb,.89)*[.58,.67,.74]+[.055,.095,.14])-rgb)
        weight *= 1-.13*aperture*min(1,(-b-.52)/1.5)
    if -12<i<128 and b<4.4:
        # Late sun projected onto the plaster behind the desk. The existing
        # direct-light pass supplies the contact shadows and occlusion.
        light = mask([(-.38,4.61,.58),(.98,4.61,.58),(.98,4.61,1.75),(-.38,4.61,1.75)],16)
        wall = rect(-1.95,1.95,.01,3.03,4.61,8)
        fade = min(1,(i+12)/10,(128-i)/20)
        lum = np.clip((rgb[:,:,1]-.26)*2.6,0,1)
        weight *= 1-.12*wall*fade
        rgb += (fade*lum*light)[:,:,None]*np.array([.136,.092,.044],dtype='f')
    rgb *= weight[:,:,None]
    rgb = (rgb-.38)*(1+amount*.105)+.38
    rgb += amount*(1-rgb)**3*np.array([.021,.033,.057],dtype='f')
    rgb *= [1+.023*enter,1,.99-.026*enter]
    rgb += rng.normal(0,.004,(h,w,1)).astype('f')*amount
    result = Image.fromarray((np.clip(rgb,0,1)*255).astype('uint8'))
    # Blank the emissive display before encoding. A frame callback can reach
    # the browser a refresh late, so the film must contain no duplicate page.
    if i>=0:
        quad = [(u*w,v*h) for u,v in pose['screen']]
        matte = Image.new('L',im.size)
        ImageDraw.Draw(matte).polygon(quad,255)
        result.paste((3,7,14),(0,0,w,h),matte.filter(ImageFilter.MaxFilter(3)))
    return result


if __name__=='__main__':
    args = ['ffmpeg','-v','error','-y']
    with Popen(args+['-f','rawvideo','-s','1280x720','-pix_fmt','rgb24','-r','24','-i','-',
                     '-c:v','libx264','-threads','3','-preset','fast','-crf','14','-pix_fmt','yuv420p',str(out/'interior.mp4')],stdin=PIPE) as pipe:
        for i,pose in enumerate(approach[:-1]+inside,start=-96):
            if i<0:
                im = Image.open(base/f'city-{i+97:04}.png').convert('RGB')
                layer = Image.open(base/f'frame-{i+97:04}.png')
                im.paste(layer,mask=layer.getchannel('A'))
            else:
                im = Image.open(room/f'frame-{i+1:04}.png').convert('RGB')
            frame = finish(im,pose,i)
            if i in [-31,-14,-1,0,15,31,54,72,103]:
                frame.resize((480,270)).save(out/f'lit{i}.jpg',quality=95)
            pipe.stdin.write(frame.tobytes())
    assert pipe.returncode==0
    run(args+['-i',str(site/'media/earth.mp4'),'-framerate','24','-i',str(base/'descent-%04d.png'),
              '-i',str(out/'interior.mp4'),'-filter_complex',
              '[0:v]scale=1280:720,fps=24,settb=AVTB,setsar=1[a];[1:v]fps=24,settb=AVTB,setsar=1[b];[a][b]xfade=transition=fade:duration=0.125:offset=4.875[ab];[2:v]settb=AVTB,setsar=1[c];[ab][c]concat=n=2:v=1:a=0[out]',
              '-map','[out]','-c:v','libx264','-threads','4','-crf','20','-preset','medium','-pix_fmt','yuv420p','-movflags','+faststart',str(out/'flight.mp4')],check=True)
