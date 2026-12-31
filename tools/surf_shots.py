"""Pictures of the surf straight from above, moving along the waterline. surf_shots.py <name> <wind> [landscape] [sand|rock] -> /tmp/drone-<name>.jpg"""
import sys
from drive import Driver
from PIL import Image
tag,wind=sys.argv[1],float(sys.argv[2]); near=sys.argv[3] if len(sys.argv)>3 else 'coast'; want=sys.argv[4] if len(sys.argv)>4 else 'sand'
s=dict(near=near,craft='paraglider',launch='hillFoot',seed=5,wind=wind)
if near=='egersund': s['site']='vardberg'
d=Driver(300,300); d.setup(**s)
r=d.page.evaluate('''async(want)=>{const g=skybound,i=g.inspect,w=i.world,cam=i.renderer.camera,m=w.sea.map,s={},c={forest:0,farm:0,sand:0,snowline:0},H=(x,z)=>w.field.height(x,z);let best=-1,B=null;
 for(let x=-3500;x<=3500;x+=25)for(let z=-3500;z<=3500;z+=25){const h=H(x,z);if(h<0||h>1)continue;w.field.surface(x,z,.5,.05,c);if((c.sand>=.4)!==(want==='sand'))continue;
  for(let k=0;k<8;k++){const a=k*Math.PI/4,p=x+Math.sin(a)*60,q=z+Math.cos(a)*60;if(H(p,q)>-1.5)continue;m.sample(p,q,s);const v=s.swell+s.fetch*.2;if(v>best){best=v;B=[x,z,a]}}}
 let [x,z,a]=B;g.mode='flying';g.persistFlight=()=>{};i.session.update=()=>{};i.session.craft.object.visible=false;document.querySelectorAll('body > *').forEach(q=>{if(!q.querySelector?.('canvas.view')&&!q.matches('canvas.view'))q.style.display='none'});
 // Follows the waterline: along it, and back to where the ground is at sea level.
 window.step=(dist)=>{const e=2;let gx=(H(x+e,z)-H(x-e,z)),gz=(H(x,z+e)-H(x,z-e)),l=Math.hypot(gx,gz)||1;x+=-gz/l*dist;z+=gx/l*dist;for(let n=0;n<4;n++){gx=(H(x+e,z)-H(x-e,z))/(2*e);gz=(H(x,z+e)-H(x,z-e))/(2*e);l=gx*gx+gz*gz||1;const h=Math.max(-1,Math.min(1,H(x,z)));x-=gx/l*h*.7;z-=gz/l*h*.7}
  const L=Math.hypot(gx,gz)||1;window.D=[gx/L,gz/L]};
 i.rig.update=()=>{const [ux,uz]=window.D;cam.up.set(ux,0,uz);cam.position.set(x-ux*12,48,z-uz*12);cam.lookAt(x-ux*12,0,z-uz*12);cam.updateMatrixWorld();i.session.craft.object.position.set(x,200,z)};
 step(0);i.rig.update();await w.warmUp(cam.position,()=>{});for(let k=0;k<300;k++){w.sea.update(.05,cam.position,w.sky,w.weather.wind,0);if(w.sea.bends&&k%3==0)await new Promise(r=>setTimeout(r,20))}return [best,B]}''',want)
print(tag,r,d.errors[:2],flush=True)
S=Image.new('RGB',(1200,1200))
for n in range(16):
  d.page.evaluate("()=>{step(1);const w=skybound.inspect.world,c=skybound.inspect.renderer.camera;w.sea.update(.33,c.position,w.sky,w.weather.wind,0)}"); d.shot('/tmp/dr.jpg',warm=False,frames=1); S.paste(Image.open('/tmp/dr.jpg'),((n%4)*300,(n//4)*300))
S.save(f'/tmp/drone-{tag}.jpg'); d.close()
