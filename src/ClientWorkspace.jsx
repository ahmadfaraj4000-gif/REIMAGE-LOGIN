import React,{useEffect,useRef,useState} from 'react';
import {Wrench,PanelsTopLeft,FolderPlus,MessagesSquare,Receipt,Mail,LogOut,Menu,PanelLeftClose,PanelLeftOpen} from 'lucide-react';
import {SITE} from './site.config';
import './workspace.css';

const sections=[
  ['projects','My projects',PanelsTopLeft],
  ['start','Start a project',FolderPlus],
  ['messages','Messages',MessagesSquare],
  ['maintenance','Maintenance',Wrench],
  ['billing','Billing & documents',Receipt]
];
export function currentSection(){
  const query=new URLSearchParams(location.search);
  if(query.has('order'))return 'projects';
  return sections.find(([key])=>key===query.get('view'))?.[0] || 'projects';
}
export default function ClientWorkspace({section,email,firstName,onSignOut,children}){
  const [compact,setCompact]=useState(()=>localStorage.getItem('client-nav')==='compact');
  const drawer=useRef(null);
  useEffect(()=>{
    const desktop=matchMedia('(min-width:901px)');
    const close=()=>{if(desktop.matches && drawer.current?.open)drawer.current.close();};
    desktop.addEventListener('change',close);
    return ()=>desktop.removeEventListener('change',close);
  },[]);
  function navigation(mobile){
    const action=mobile?'Close navigation':compact?'Expand sidebar':'Collapse sidebar';
    const Toggle=!mobile && compact?PanelLeftOpen:PanelLeftClose;
    return <>
      <div className="workspace-logo"><img src={SITE.logo} alt="RE IMAGE"/></div>
      <button className="rail-control" title={action} aria-label={action} aria-expanded={mobile || !compact} onClick={()=>{
        if(mobile)drawer.current.close();else{setCompact(!compact);localStorage.setItem('client-nav',compact?'expanded':'compact');}
      }}><Toggle/><span>{mobile?'Close menu':'Collapse'}</span></button>
      <nav aria-label="Client navigation">{sections.map(([key,label,Icon])=><a key={key} href={'/?view='+key} aria-label={label} title={label} aria-current={section===key?'page':undefined}><Icon/><span>{label}</span></a>)}</nav>
      <div className="rail-footer"><a href="mailto:reimagebs@gmail.com" title="Email RE IMAGE" aria-label="Email RE IMAGE"><Mail/><span>Email RE IMAGE</span></a>
      <button onClick={onSignOut} aria-label="Sign out" title="Sign out"><LogOut/><span>Sign out</span></button></div>
    </>;
  }
  return <div className={'client-workspace'+(compact?' compact':'')}>
    <aside className="workspace-rail">{navigation(false)}</aside>
    <dialog className="workspace-drawer" ref={drawer} onClick={e=>{if(e.target===drawer.current && e.clientX>drawer.current.getBoundingClientRect().right)drawer.current.close();}}><div className="workspace-rail">{navigation(true)}</div></dialog>
    <div className="workspace-page"><header className="workspace-header"><button className="mobile-open" onClick={()=>drawer.current.showModal()} aria-label="Open navigation"><Menu/></button><strong>{firstName?'Hello, '+firstName:'Client Portal'}</strong><span>{email}</span></header>
    <main className="workspace-content">{children}</main></div>
  </div>;
}
