import { Link } from 'react-router-dom';
import { Layers3 } from 'lucide-react';

export function Wordmark(){
  return <span className="wordmark"><Layers3 size={27} strokeWidth={2.5}/>Episteme</span>
}

const images=import.meta.glob<string>('./prints/*.svg',{eager:true,import:'default'});
const covers = [
  ['timeline','Project Archive','/archive'],['mission','Knowledge Universe','/universe'],
  ['performance','Similarity Lab','/similarity'],['lab','Extension Studio','/extensions'],
  ['dashboard','Submissions','/submissions'],['tree','Discover','/discover']
];
export function Prints({cover='mission',interactive=false}:{cover?:string;interactive?:boolean}){
  const center=covers.find(c=>c[0]===cover)??covers[1];
  const index=covers.indexOf(center);
  const left=covers[(index+covers.length-1)%covers.length];
  const right=covers[(index+1)%covers.length];
  return <div className="prints" aria-hidden={!interactive} onPointerMove={event=>{
    const el=event.currentTarget, box=el.getBoundingClientRect();
    el.style.setProperty('--turn',((event.clientX-box.left)/box.width-.5)*20+'deg');
  }} onPointerLeave={event=>event.currentTarget.style.removeProperty('--turn')}>
    {[left,right,center].map(([name,label,path])=>{
      const image=<img src={images['./prints/'+name+'.svg']} alt="" draggable={false}/>;
      return interactive?<Link key={name} to={path} aria-label={'Explore '+label} title={label}>{image}</Link>:<span key={name}>{image}</span>
    })}
  </div>
}
