// 原创仿真模型；组织方式参考 future-yard 的空间 ID 与坐标契约。
// 每个指标来自同一设备样本，端口流量、机柜、机房和园区逐级汇总。
export type Status = 'online' | 'congestion' | 'offline';
export type PortStatus = Status | 'idle';
export type IncidentType = 'offline' | 'congestion';
export interface Metric {
  time: number;
  traffic: number;
  latency: number | null;
  loss: number;
  status: Status;
  online: number;
  total: number;
}
export interface Device {
  id: string; rack: string; hall: string; name: string;
  portCount: number; capacity: number; ip: string;
}
export interface Rack {
  id:string; hall:string; name:string; row:number; col:number;
  x:number; z:number; devices:Device[];
}
export interface Hall {
  id:string; name:string; x:number; z:number; width:number; depth:number;
  racks:Rack[];
}
export interface Port {
  id:string; index:number; status:PortStatus; traffic:number;
  latency:number|null; loss:number;
}
export interface Alert { id:string; type:IncidentType; time:number }
const TICK_SECONDS = 2;
const MAX_HISTORY = 120;
const hash = (str:string) => [...str].reduce((acc,c)=>Math.imul(acc ^ c.charCodeAt(0),16777619)>>>0,2166136261);
const clamp = (v:number,a:number,b:number) => Math.min(b,Math.max(a,v));
export class AtlasSimulation {
  private readonly seed:number;
  time=0;
  readonly halls:Hall[]=[];
  readonly racks:Rack[]=[];
  readonly devices:Device[]=[];
  readonly events=new Map<string,Alert>();
  readonly records=new Map<string,Metric[]>();
  private readonly deviceMap = new Map<string,Device>();
  private readonly rackMap = new Map<string,Rack>();
  private readonly portMap = new Map<string,{device:Device,index:number}>();
  constructor(seed=71) {
    this.seed=seed>>>0;
    const plans = [{id:'A',name:'Hall A',x:10,z:5,width:21,depth:15},{id:'B',name:'Hall B',x:-15,z:-8,width:21,depth:15}];
    for (const [h,plan] of plans.entries()){
      const hall:Hall={...plan,racks:[]};
      this.halls.push(hall); this.records.set(hall.id,[]);
      for(let i=0;i<12;i++){
        const row=Math.floor(i/4),col=i%4;
        const id=hall.id+'-R'+String(i+1).padStart(2,'0');
        const rack:Rack={id,hall:hall.id,name:'Rack '+String(i+1).padStart(2,'0'),row,col,x:hall.x+(col-1.5)*3.15,z:hall.z+(row-1)*3.65,devices:[]};
        this.racks.push(rack);hall.racks.push(rack);this.rackMap.set(id,rack);this.records.set(id,[]);
        for(let j=0;j<4;j++){
          const d:Device={id:id+'-SW'+(j+1),rack:id,hall:hall.id,name:'Switch '+(j+1),portCount:24,capacity:10,ip:'10.'+(24+h)+'.'+(i+1)+'.'+(j+10)};
          this.devices.push(d);rack.devices.push(d);this.deviceMap.set(d.id,d);this.records.set(d.id,[]);
          for(let p=1;p<=d.portCount;p++) this.portMap.set(d.id+'-P'+String(p).padStart(2,'0'),{device:d,index:p});
        }
      }
    }
    this.records.set('all',[]);
    for(let i=0;i<MAX_HISTORY;i++)this.tick();
  }
  has(id:string):boolean{return this.records.has(id)||this.portMap.has(id)}
  getDevice(id:string):Device|undefined{return this.deviceMap.get(id)??this.portMap.get(id)?.device}
  getRack(id:string):Rack|undefined{return this.rackMap.get(id)??this.rackMap.get(this.getDevice(id)?.rack??'')}
  getHall(id:string):Hall|undefined{const key=this.getRack(id)?.hall??id;return this.halls.find(h=>h.id===key)}
  metric(id:string):Metric|undefined {
    const ref=this.portMap.get(id);
    if(ref){const m=this.records.get(ref.device.id)?.at(-1);return m?this.portMetric(ref.device,ref.index,m):undefined}
    return this.records.get(id)?.at(-1);
  }
  tick():Metric {this.time+=TICK_SECONDS;this.measure();return this.snapshot()}
  private measure(replace=false,affected?:string){
    for(const [i,d] of this.devices.entries()){
      if(affected && d.id!==affected)continue;
      const status=this.events.get(d.id)?.type??'online';
      const random=(channel:string)=>hash(this.seed+':'+d.id+':'+this.time+':'+channel)/4294967296;
      // 周期 + 设备差异 + 可复现噪声；所有流量被容量约束。
      let traffic=clamp(3.8+0.96*Math.sin(this.time/33)+0.48*Math.sin(this.time/11)+1.35*Math.sin(this.time/25+i*.56)+.65*Math.sin(this.time/9+i*.9)+(random("traffic")-.5)*.8,0.15,d.capacity);
      let latency:number|null=2.6+traffic*.49+random("latency")*1.25,loss=random("loss")*.11;
      if(status==='offline'){traffic=0;latency=null;loss=100}
      if(status==='congestion'){traffic=9.4+random("incident-traffic")*.55;latency=38+random("incident-latency")*22;loss=5+random("incident-loss")*7}
      this.push(d.id,{time:this.time,traffic,latency,loss,status,online:status==='offline'?0:1,total:1},replace);
    }
    for(const r of this.racks)this.aggregate(r.id,r.devices,replace);
    for(const h of this.halls)this.aggregate(h.id,h.racks.flatMap(r=>r.devices),replace);
    this.aggregate('all',this.devices,replace);
  }
  private push(id:string,row:Metric,replace:boolean){
    const a=this.records.get(id)!;
    if(replace)a.pop();a.push(row);if(a.length>MAX_HISTORY)a.shift();
  }
  private aggregate(id:string,devices:Device[],replace:boolean){
    const ms=devices.map(d=>this.metric(d.id)!);
    const latency=ms.filter(m=>m.latency!==null);
    const total=devices.length,online=ms.reduce((s,m)=>s+m.online,0);
    this.push(id,{time:this.time,traffic:ms.reduce((s,m)=>s+m.traffic,0),latency:latency.length?latency.reduce((s,m)=>s+(m.latency??0),0)/latency.length:null,loss:ms.reduce((s,m)=>s+m.loss,0)/total,online,total,status:ms.some(m=>m.status==='offline')?'offline':ms.some(m=>m.status==='congestion')?'congestion':'online'},replace)
  }
  private portWeights(d:Device):number[]{
    return Array.from({length:d.portCount},(_,i)=>(i+1)%6===0?0:0.36+(hash(d.id+':'+(i+1))%1000)/1000)
  }
  private portsFor(d:Device,m:Metric):Port[]{
    const weights=this.portWeights(d),sum=weights.reduce((a,b)=>a+b,0);
    const congestIndex=weights.findIndex(w=>w===Math.max(...weights));
    // 流量总量保持守恒；异常状态由设备事件定义。
    return weights.map((w,i)=>{
      const status:PortStatus=m.status==='offline'?'offline':w===0?'idle':m.status==='congestion'&&i===congestIndex?'congestion':'online';
      return {id:d.id+'-P'+String(i+1).padStart(2,'0'),index:i+1,status,traffic:m.traffic*w/sum,latency:status==='idle'||status==='offline'?null:m.latency,loss:status==='idle'?0:m.loss};
    });
  }
  ports(id:string):Port[]{
    const d=this.getDevice(id);const m=d?this.metric(d.id):undefined;
    return d&&m?this.portsFor(d,m):[];
  }
  private portMetric(d:Device,index:number,m:Metric):Metric{
    const p=this.portsFor(d,m)[index-1];
    return {time:m.time,traffic:p.traffic,latency:p.latency,loss:p.loss,status:p.status==='idle'?'online':p.status,online:p.status==='offline'?0:1,total:1};
  }
  incident(id:string,type:IncidentType):boolean{
    if(!this.deviceMap.has(id)||!['offline','congestion'].includes(type))return false;
    this.events.set(id,{id,type,time:this.time});this.measure(true,id);return true;
  }
  recover(id:string):boolean{if(!this.events.delete(id))return false;this.measure(true,id);return true}
  alerts():Alert[]{return [...this.events.values()].map(x=>({...x}))}
  snapshot(id='all'):Metric {const m=this.metric(id);if(!m)throw new RangeError('Unknown spatial ID '+id);return {...m}}
  history(id='all',count=60):Metric[]{
    const ref=this.portMap.get(id);
    if(ref)return (this.records.get(ref.device.id)??[]).slice(-count).map(m=>this.portMetric(ref.device,ref.index,m));
    return (this.records.get(id)??[]).slice(-count);
  }
}
