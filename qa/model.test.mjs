import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AtlasSimulation } from '../src/model.ts';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
test('two halls, 24 unique racks, 96 unique 24-port switches, valid parent and coordinates',()=>{
 const s=new AtlasSimulation();
 assert.equal(s.halls.length,2);assert.equal(s.racks.length,24);assert.equal(s.devices.length,96);
 assert.equal(new Set(s.devices.map(d=>d.id)).size,96);
 for(const h of s.halls){assert.equal(h.racks.length,12);for(const r of h.racks){
 assert.equal(r.hall,h.id);assert.ok(Math.abs(r.x-h.x)<h.width/2);assert.ok(Math.abs(r.z-h.z)<h.depth/2);assert.equal(r.devices.length,4);
 for(const d of r.devices){assert.equal(d.portCount,24);assert.equal(s.getDevice(d.id)?.rack,r.id);assert.equal(s.getHall(d.id)?.id,h.id);}
 }}
});
test('seeded telemetry is deterministic and within capacity',()=>{
 const s=new AtlasSimulation(71),t=new AtlasSimulation(71);
 assert.deepEqual(s.history(),t.history());
 for(const d of s.devices)for(const m of s.history(d.id,120)){assert.ok(m.traffic>=0&&m.traffic<=d.capacity);assert.ok(m.latency>=0);assert.ok(m.loss>=0);}
 assert.notDeepEqual(s.history(),new AtlasSimulation(99).history());
});
test('port->device->rack->hall->campus traffic conservation, 24 ports and selection history',()=>{
 const s=new AtlasSimulation();
 for(const d of s.devices){const ps=s.ports(d.id);assert.equal(ps.length,24);near(ps.reduce((a,p)=>a+p.traffic,0),s.snapshot(d.id).traffic);
 for(const p of ps){assert.ok(s.has(p.id));near(s.snapshot(p.id).traffic,p.traffic);assert.equal(s.history(p.id,120).length,120);}}
 for(const r of s.racks)near(s.snapshot(r.id).traffic,r.devices.reduce((a,d)=>a+s.snapshot(d.id).traffic,0));
 for(const h of s.halls)near(s.snapshot(h.id).traffic,h.racks.reduce((a,r)=>a+s.snapshot(r.id).traffic,0));
 near(s.snapshot().traffic,s.halls.reduce((a,h)=>a+s.snapshot(h.id).traffic,0));assert.equal(s.snapshot().total,96);
});
test('congestion, offline, restoration propagate status/count/history without perturbing unrelated devices',()=>{
 const s=new AtlasSimulation();const id='A-R07-SW2',other='B-R01-SW1',baseline=s.snapshot(id),untouched=s.snapshot(other),otherHall=s.snapshot('B'),n=s.history(id,120).length;
 assert.equal(s.incident(id,'congestion'),true);
 assert.equal(s.snapshot(id).status,'congestion');assert.ok(s.ports(id).some(p=>p.status==='congestion'));
 assert.equal(s.snapshot('A').status,'congestion');assert.equal(s.snapshot().status,'congestion');assert.equal(s.alerts()[0].time,s.time);
 assert.deepEqual(s.snapshot(other),untouched);assert.deepEqual(s.snapshot('B'),otherHall);assert.equal(s.history(id,120).length,n);
 assert.equal(s.incident(id,'offline'),true);assert.equal(s.snapshot(id).traffic,0);
 assert.equal(s.snapshot(id).latency,null);assert.equal(s.snapshot('A-R07').online,3);assert.equal(s.snapshot('A').online,47);assert.equal(s.snapshot().online,95);
 assert.ok(s.ports(id).every(p=>p.status==='offline'&&p.traffic===0));
 assert.equal(s.recover(id),true);assert.deepEqual(s.snapshot(id),baseline);assert.equal(s.snapshot().online,96);assert.deepEqual(s.alerts(),[]);
});
test('history stays bounded, event time stable, unknown IDs rejected',()=>{
 const s=new AtlasSimulation();assert.equal(s.incident('bad','offline'),false);assert.equal(s.recover('bad'),false);
 assert.equal(s.has('bad'),false);assert.throws(()=>s.snapshot('bad'));s.incident('A-R01-SW1','offline');const start=s.alerts()[0].time;
 for(let i=0;i<150;i++)s.tick();
 assert.equal(s.history('all',999).length,120);assert.equal(s.alerts()[0].time,start);
 assert.equal(s.snapshot('A-R01-SW1').status,'offline');
});
