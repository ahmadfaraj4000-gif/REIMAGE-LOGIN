import {useEffect,useState} from 'react';
import {supabase} from './supabaseClient';

function contact(user,order={},request={}){
  const meta=user.user_metadata || {};
  const person=value=>typeof value==='string' && value.trim() && !value.includes('@') ? value.trim() : '';
  const profileName=[person(meta.first_name),person(meta.last_name)].filter(Boolean).join(' ');
  const requestName=[person(request.first_name),person(request.last_name)].filter(Boolean).join(' ');
  const name=person(meta.full_name)||person(meta.name)||profileName||person(order.buyer_name)||requestName;
  return {name,first:person(meta.first_name)||name.split(/\s+/)[0],
    business:meta.business_name||order.business_name||request.business_name||'',
    phone:user.phone||meta.phone||order.contact_phone||request.phone||''};
}
export function useCustomerContact(user){
  const [value,setValue]=useState(()=>contact(user));
  useEffect(()=>{
    let active=true;
    async function load(){
      const [auth,orders,requests]=await Promise.all([
        supabase.auth.getUser(),
        supabase.from('store_orders').select('buyer_name,business_name,contact_phone').eq('customer_id',user.id).order('created_at',{ascending:false}).limit(1),
        supabase.from('start_requests').select('first_name,last_name,business_name,phone').or('customer_id.eq.'+user.id+',email.eq.'+user.email).order('created_at',{ascending:false}).limit(1)
      ]);
      if(active)setValue(contact(auth.data?.user||user,orders.data?.[0],requests.data?.[0]));
    }
    load().catch(()=>{});return ()=>{active=false;};
  },[user.id,user.email]);
  return value;
}
