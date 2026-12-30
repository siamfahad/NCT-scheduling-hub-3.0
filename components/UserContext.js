'use client';
import {createContext,useContext,useEffect,useState} from 'react';
import {useRouter,usePathname} from 'next/navigation';
const Context=createContext();
export function UserRoleProvider({children}){
 const router=useRouter(),path=usePathname();const [user,setUser]=useState(null),[loading,setLoading]=useState(true);
 async function refresh(){try{const r=await fetch('/api/session',{cache:'no-store'});const u=r.ok?await r.json():null;setUser(u);return u;}catch{setUser(null);return null;}finally{setLoading(false);}}
 useEffect(()=>{refresh();},[]);
 useEffect(()=>{if(!loading&&!user&&path!=='/')router.replace('/');},[loading,user,path,router]);
 async function logout(){const r=await fetch('/api/logout',{method:'POST'});if(!r.ok){alert('Sign out failed. Try again.');return;}setUser(null);router.replace('/');}
 const denied=user&&user.role!==1&&["/schedule","/users","/staff","/calendar","/master-schedule-calendar","/instructors","/announcements"].includes(path);
 return <Context.Provider value={{...user,userName:user?.username,role:user?.role??0,refresh,logout}}>{path==='/'?children:loading?<div className="p-8">Loading workspace…</div>:user?<div>{user.mode==='demo'&&<div className="bg-amber-100 text-amber-950 px-5 py-2 text-sm text-center">Interactive demo · Fictional data · Isolated workspace expires after 24 hours</div>}{denied?<div className="p-8"><h1 className="text-2xl">Access denied</h1><p>Administrator access required.</p><a href="/dashboard">Return to dashboard</a></div>:children}</div>:<div className="p-8">Returning to sign in…</div>}</Context.Provider>;
}
export const useUserRole=()=>useContext(Context);
