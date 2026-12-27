import * as echarts from 'echarts/core';
import {LineChart} from 'echarts/charts';
import {GridComponent, TooltipComponent} from 'echarts/components';
import {CanvasRenderer} from 'echarts/renderers';
import {AtlasSimulation, type Device, type Hall, type IncidentType, type Metric, type Port, type PortStatus, type Rack} from './model.ts';
import {createScene} from './scene.ts';

echarts.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

type Mode = 'overview' | 'network' | 'incidents';
type Level = 'campus' | 'hall' | 'rack' | 'device';
type Scope = {hall?: Hall; rack?: Rack; device?: Device; port?: Port; level: Level};
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing atlas element: ${id}`);
  return node as T;
};
const svgNS = 'http://www.w3.org/2000/svg';
const sim = new AtlasSimulation(71);
const range = 60;
const doc = document.documentElement;
let selection = 'all';
let mode: Mode = 'overview';
let paused = false;
let scene: ReturnType<typeof createScene> | undefined;
let sceneLost = false;
const sceneAvailable = () => Boolean(scene) && !sceneLost;
let graphSignature = '';
let incidentSignature = '';
let portDevice = '';
let lastChartPoints = 0;
const lastLocation: {hall?: string; rack?: string; device?: string; port?:string} = {};
const chartHost = $('traffic-chart');
const trafficModule = $('traffic-module');
const scenarioDevice = $<HTMLSelectElement>('simulate-device');
const compactLayout = matchMedia('(max-width: 760px)');
const clock = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2,'0')}`;
const titleOf = (status: PortStatus) => ({online:'Online', congestion:'Congestion', offline:'Offline', idle:'Idle'})[status];
const flow = (n: number, decimals = 1) => `${n.toFixed(decimals)} Gb/s`;
const millis = (n: number | null) => n === null ? '—' : `${n.toFixed(1)} ms`;
const percentage = (n: number, decimals = 2) => `${n.toFixed(decimals)}%`;

function scope(id = selection): Scope {
  const device = sim.getDevice(id), rack = sim.getRack(id), hall = sim.getHall(id);
  const port = device && device.id !== id ? sim.ports(device.id).find(p => p.id === id) : undefined;
  return {device, rack, hall, port, level: device ? 'device' : rack ? 'rack' : hall ? 'hall' : 'campus'};
}
function text(id: string, value: string) { $(id).textContent = value; }
function button(label: string, action: () => void, className = '') {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = className;
  el.textContent = label;
  el.addEventListener('click', action);
  return el;
}
function setStatus(el: HTMLElement, status: PortStatus, custom?: string) {
  el.dataset.status = status;
  el.textContent = custom ?? titleOf(status);
}
function announce(message: string) { $('announcement').textContent = message; }
function scopedTitle(current: Scope) {
  return current.port ? `Port ${current.port.index}` : current.device?.id ?? current.rack?.name ?? current.hall?.name ?? 'Campus 01';
}
function remember(current: Scope) {
  if (current.hall) lastLocation.hall = current.hall.id;
  if (current.rack) lastLocation.rack = current.rack.id;
  if (current.device) lastLocation.device = current.device.id;
  if (current.port) lastLocation.port=current.port.id;
}

function select(id: string, spoken = true) {
  if (!sim.has(id)) return;
  const changed = selection !== id;
  const active = document.activeElement;
  const restoreGuideFocus = active instanceof HTMLElement && $('scope-navigation').contains(active);
  const restoreLocationFocus = active instanceof HTMLElement && $('breadcrumbs').contains(active);
  const restoreGraphFocus = active instanceof SVGElement && $('topology').contains(active);
  selection = id;
  const current = scope();
  remember(current);
  if (current.device) scenarioDevice.value = current.device.id;
  if (changed) {
    scene?.select(id);
    renderLocation(current);
    renderScopeNavigation(current);
    renderDepth(current);
    placePanels(current);
  }
  update();
  if (changed && restoreGuideFocus) {
    ($('scope-navigation').querySelector<HTMLButtonElement>('button') ?? $('scope-panel')).focus({preventScroll:true});
  } else if (changed && restoreLocationFocus) {
    ($('breadcrumbs').querySelector<HTMLButtonElement>('button:last-of-type') ?? $('scope-panel')).focus({preventScroll:true});
  } else if (changed && restoreGraphFocus) {
    $('topology').querySelector<SVGGElement>('[aria-current="true"]')?.focus({preventScroll:true});
  }
  if (changed && spoken) announce(`Selected ${scopedTitle(current)}`);
}

function setMode(next: Mode) {
  mode = next;
  applyMode();
  placePanels(scope());
  update();
  announce(next === 'overview' ? (sceneAvailable() ? '3D overview' : '2D overview') : next === 'network' ? 'Network topology' : 'Incidents and failure simulation');
}

function applyMode() {
  const available = sceneAvailable();
  const is3D = available && mode !== 'network';
  doc.dataset.mode = mode;
  doc.dataset.renderer = available ? 'three-webgl' : 'topology-fallback';
  $('canvas-host').hidden = !is3D;
  $('labels').hidden = !is3D;
  $('topology').hidden = is3D;
  $('renderer-note').hidden = available;
  $('camera-controls').hidden = !is3D;
  scene?.setVisible(is3D);
  document.querySelectorAll<HTMLButtonElement>('.view-tabs button').forEach(el => {
    el.setAttribute('aria-pressed', String(el.dataset.mode === mode));
  });
}

function renderLocation(current: Scope) {
  const list = [{id:'all', label:'Campus 01'}];
  if (current.hall) list.push({id:current.hall.id, label:current.hall.name});
  if (current.rack) list.push({id:current.rack.id, label:current.rack.name});
  if (current.device) list.push({id:current.device.id, label:current.device.name});
  if (current.port) list.push({id:current.port.id, label:`P${current.port.index.toString().padStart(2,'0')}`});
  const bar = $('breadcrumbs');
  bar.replaceChildren();
  list.forEach((location, index) => {
    if (index) {
      const divider = document.createElement('span');
      divider.className = 'separator';
      divider.setAttribute('aria-hidden','true');
      divider.textContent = '/';
      bar.append(divider);
    }
    if (location.id === selection) {
      const mark = document.createElement('span');
      mark.setAttribute('aria-current','location');
      mark.textContent = location.label;
      bar.append(mark);
    } else {
      bar.append(button(location.label, () => select(location.id), 'breadcrumb-link'));
    }
  });
}
function renderScopeNavigation(current: Scope) {
  const container = $('scope-navigation');
  container.replaceChildren();
  const items = current.device
    ? (current.rack?.devices ?? []).filter(d => d.id !== current.device?.id).map(d => ({id:d.id, label:d.name}))
    : current.rack ? current.rack.devices.map(d => ({id:d.id,label:d.name}))
    : current.hall ? current.hall.racks.map(r => ({id:r.id,label:`R${r.id.slice(-2)}`}))
    : sim.halls.map(h => ({id:h.id,label:h.name}));
  for (const item of items) {
    const el = button(item.label, () => select(item.id), 'drill-item');
    el.dataset.id = item.id;
    el.setAttribute('aria-label', `Open ${item.label}`);
    container.append(el);
  }
  if (!current.hall) {
    const network = button('View network →', () => setMode(mode === 'network' ? 'overview' : 'network'), 'scope-back');
    network.id = 'toggle-network';
    container.append(network);
  }
}
function levelTarget(level: Level, current: Scope): string {
  const backHall = current.hall ?? sim.getHall(lastLocation.hall ?? '') ?? sim.halls[0];
  const storedRack = sim.getRack(lastLocation.rack ?? '');
  const backRack = current.rack ?? (storedRack?.hall === backHall.id ? storedRack : undefined) ?? backHall.racks[0];
  const storedDevice = sim.getDevice(lastLocation.device ?? '');
  const backDevice = current.device ?? (storedDevice?.rack === backRack.id ? storedDevice : undefined) ?? backRack.devices[0];
  switch (level) {
    case 'campus': return 'all';
    case 'hall': return backHall.id;
    case 'rack': return backRack.id;
    case 'device': return lastLocation.port&&sim.getDevice(lastLocation.port)?.id===backDevice.id?lastLocation.port:backDevice.id;
  }
}
function renderDepth(current: Scope) {
  document.querySelectorAll<HTMLButtonElement>('#depth-controls button').forEach(el => {
    el.setAttribute('aria-pressed', String(el.dataset.level === current.level));
  });
}
function placePanels(current: Scope) {
  const showDevice = Boolean(current.device) && mode !== 'incidents';
  $('detail-drawer').hidden = !showDevice;
  $('incident-drawer').hidden = mode !== 'incidents';
  $('traffic-panel').hidden = showDevice;
  doc.dataset.detail = String(showDevice);
  const into = showDevice ? $('device-chart-slot') : $('traffic-panel');
  if (trafficModule.parentElement !== into) {
    into.append(trafficModule);
    requestAnimationFrame(() => chart.resize());
  }
}
function renderScope(current: Scope, data: Metric) {
  const totalRacks = current.hall?.racks.length ?? sim.racks.length;
  const caption = current.port ? `PORT ${current.port.index.toString().padStart(2,'0')}`
    : current.device ? 'NETWORK SWITCH' : current.rack ? `HALL ${current.rack.hall}` : current.hall ? 'DATA HALL' : 'SITE 01';
  text('scope-kicker', caption);
  text('scope-title', scopedTitle(current));
  text('scope-count', current.port ? flow(current.port.traffic, 2)
    : current.device ? `${current.device.portCount} ports · ${current.device.capacity} Gb/s`
    : current.rack ? `${data.online}/${data.total} switches online`
    : `${totalRacks} racks · ${data.total} switches`);
  const status = current.port?.status ?? data.status;
  const statusName = !current.device && !current.port && status === 'offline' && data.online > 0 ? 'Degraded' : undefined;
  setStatus($('scope-status'), status, statusName);
  document.querySelectorAll<HTMLButtonElement>('#scope-navigation [data-id]').forEach(el => {
    el.dataset.status = sim.metric(el.dataset.id ?? '')?.status ?? 'online';
  });
  const toggle = document.getElementById('toggle-network');
  if (toggle) toggle.textContent = mode === 'network' ? 'View overview →' : 'View network →';
}
function renderDevice(current: Scope) {
  const d = current.device;
  if (!d) return;
  const data = sim.snapshot(d.id);
  text('device-location', `HALL ${d.hall} · ${current.rack?.name.toUpperCase() ?? ''} · ${d.ip}`);
  text('device-title', d.id);
  text('device-traffic', flow(data.traffic));
  text('device-latency', millis(data.latency));
  text('device-loss', percentage(data.loss));
  text('port-count', `(${d.portCount})`);
  setStatus($('device-status'), data.status);
  const ports = sim.ports(d.id);
  const host = $('ports');
  if (portDevice !== d.id) {
    portDevice = d.id;
    host.replaceChildren();
    for (const port of ports) {
      const el = button(String(port.index), () => select(selection === port.id ? d.id : port.id), 'port');
      el.dataset.port = port.id;
      const light = document.createElement('span');
      light.setAttribute('aria-hidden','true');
      el.append(light);
      host.append(el);
    }
  }
  for (const [index, port] of ports.entries()) {
    const el = host.children[index] as HTMLButtonElement;
    if (!el) continue;
    el.dataset.status = port.status;
    el.setAttribute('aria-pressed', String(selection === port.id));
    el.setAttribute('aria-label', `Port ${port.index}: ${titleOf(port.status)}, ${flow(port.traffic, 2)}`);
    el.title = el.getAttribute('aria-label') ?? '';
  }
  const readout = $('port-readout');
  const p = current.port;
  if (!p) {
    if (readout.textContent !== 'Select a port for link details.') readout.textContent = 'Select a port for link details.';
  } else {
    const summary = `Port ${p.index} · ${titleOf(p.status)} · ${flow(p.traffic, 2)} · ${millis(p.latency)}`;
    if (readout.dataset.summary !== summary) {
      const label = document.createElement('strong');
      label.textContent = `Port ${p.index}`;
      const status = document.createElement('span');
      status.className = 'status-label';
      setStatus(status, p.status);
      readout.replaceChildren(label, status, document.createTextNode(`${flow(p.traffic, 2)} · ${millis(p.latency)}`));
      readout.dataset.summary = summary;
    }
  }
  if (!p) readout.dataset.summary = '';
}
function renderIncidents() {
  const alerts = sim.alerts();
  const badge = $('incident-badge');
  badge.hidden = alerts.length === 0;
  badge.textContent = String(alerts.length);
  const statusKey = alerts.map(a => `${a.id}:${a.type}:${a.time}`).sort().join('|');
  if (incidentSignature !== statusKey || !$('incident-list').childElementCount) {
    incidentSignature = statusKey;
    const host = $('incident-list');
    host.replaceChildren();
    if (!alerts.length) {
      const message = document.createElement('p');
      message.className = 'incident-empty';
      message.textContent = 'No active incidents.';
      host.append(message);
    }
    for (const alert of alerts) {
      const title = alert.type === 'offline' ? 'Offline' : 'Congested';
      const el = button(alert.id, () => { setMode(sceneAvailable() ? 'overview' : 'network'); select(alert.id); }, 'incident-link');
      el.dataset.incident = alert.id;
      const detail = document.createElement('span');
      detail.textContent = `${title} · ${clock(alert.time)} →`;
      el.append(detail);
      host.append(el);
    }
  }
  $<HTMLButtonElement>('simulate-recover').disabled = !alerts.some(a => a.id === scenarioDevice.value);
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, value?: string) {
  const node = document.createElementNS(svgNS, tag);
  for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, String(val));
  if (value !== undefined) node.textContent = value;
  return node;
}
function renderTopology(current: Scope) {
  if ($('topology').hidden) return;
  const compact = compactLayout.matches;
  const midpoint = compact ? 220 : 460;
  const sig = selection + '|' + Number(compact) + '|' + sim.alerts().map(a => `${a.id}:${a.type}`).sort().join('|');
  if (graphSignature === sig) return;
  graphSignature = sig;
  const graph = svg('svg', {viewBox:compact ? '0 0 440 365' : '0 0 920 480', role:'group','aria-label':'Interactive logical network topology'});
  const edges = svg('g', {'aria-hidden':'true'}), nodes = svg('g');
  graph.append(edges, nodes);
  function edge(x1: number, y1: number, x2: number, y2: number, s: PortStatus) {
    const bend = y1 + (y2-y1)*.45;
    edges.append(svg('path',{class:'graph-edge',d:`M${x1} ${y1} V${bend} H${x2} V${y2}`,'data-status':s}));
  }
  function node(id: string, x: number, y: number, width: number, height: number, name: string, sub: string, status: PortStatus) {
    const g=svg('g',{class:'graph-node','data-id':id,'data-status':status,tabindex:0,role:'button',
      'aria-label':`${name}, ${titleOf(status)}`, 'aria-current': String(selection===id), transform:`translate(${x} ${y})`});
    g.append(svg('rect',{x:-width/2,y:-height/2,width,height}),
      svg('circle',{cx:-width/2+11,cy:-height/2+10,r:3}),
      svg('text',{y:sub?-2:5},name));
    if (sub) g.append(svg('text',{class:'graph-subtitle',y:height/2-9},sub));
    g.addEventListener('click', () => select(id));
    g.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(id); }
    });
    nodes.append(g);
  }
  const metric = (id: string) => sim.snapshot(id);
  const lineStatus = (id: string) => metric(id).status;
  const header = svg('text',{class:'graph-title',x:midpoint,y:compact ? 23 : 29},'LOGICAL NETWORK');
  graph.prepend(header);
  if (current.device) {
    const d = current.device;
    const rackY = compact ? 58 : 75;
    const deviceY = compact ? 112 : 166;
    node(current.rack!.id,midpoint,rackY,180,44,current.rack!.name,'Back to rack',lineStatus(current.rack!.id));
    node(d.id,midpoint,deviceY,190,compact ? 47 : 55,d.id,`${d.portCount} ports`,lineStatus(d.id));
    edge(midpoint,rackY+22,midpoint,deviceY-(compact ? 23 : 27),lineStatus(d.id));
    for (const [i,p] of sim.ports(d.id).entries()) {
      const cols=compact ? 6 : 8, row=Math.floor(i/cols);
      const x=compact ? 45+(i%cols)*70 : 84+(i%cols)*107.5;
      const y=compact ? 169+row*45 : 254+row*70;
      edge(midpoint,(compact ? 136 : 194)+row*6,x,y-(compact ? 15 : 19),p.status);
      node(p.id,x,y,compact ? 54 : 72,compact ? 30 : 38,`P${p.index}`,'',p.status);
    }
  } else if (current.rack) {
    const rack=current.rack;
    node(rack.hall,midpoint,compact ? 64 : 94,180,51,current.hall!.name,'Back to hall',lineStatus(rack.hall));
    node(rack.id,midpoint,compact ? 132 : 198,183,55,rack.name,'4 switches',lineStatus(rack.id));
    edge(midpoint,compact ? 89 : 119,midpoint,compact ? 104 : 170,lineStatus(rack.id));
    for (const [i,d] of rack.devices.entries()) {
      const x=compact ? 123+(i%2)*194 : 130+i*220;
      const y=compact ? 223+Math.floor(i/2)*72 : 335;
      const st=lineStatus(d.id);
      edge(midpoint,compact ? 159 : 225,x,y-30,st);
      node(d.id,x,y,166,60,d.id,`${d.portCount} ports`,st);
    }
  } else if (current.hall) {
    const hall=current.hall;
    node('all',midpoint,compact ? 53 : 66,168,39,'Campus 01','',lineStatus('all'));
    node(hall.id,midpoint,compact ? 107 : 143,170,48,hall.name,`${hall.racks.length} racks`,lineStatus(hall.id));
    edge(midpoint,compact ? 72 : 85,midpoint,compact ? 83 : 119,lineStatus(hall.id));
    for (const [i,r] of hall.racks.entries()) {
      const x=compact ? 55+(i%4)*110 : 130+(i%4)*220;
      const y=compact ? 168+Math.floor(i/4)*57 : 231+Math.floor(i/4)*80, m=metric(r.id);
      edge(midpoint,(compact ? 131 : 167)+Math.floor(i/4)*6,x,y-25,m.status);
      node(r.id,x,y,compact ? 93 : 160,50,r.name,compact ? `${m.online}/${m.total} online` : `${m.online}/${m.total} switches online`,m.status);
    }
  } else {
    node('all',midpoint,compact ? 104 : 147,218,62,'Campus 01',`${sim.devices.length} switches`,lineStatus('all'));
    for (const [i,h] of sim.halls.entries()) {
      const x=compact ? 115+i*210 : 270+i*380, m=metric(h.id);
      edge(midpoint,compact ? 135 : 178,x,compact ? 188 : 262,m.status);
      node(h.id,x,compact ? 223 : 297,196,70,h.name,`${h.racks.length} racks · ${m.online}/${m.total} online`,m.status);
    }
  }
  // Responsive topology rebuilds must not strand a keyboard user on body.
  // Preserve the same node outside selection changes; select() separately
  // restores the current location when a drill-down has removed that node.
  const host = $('topology');
  const active = document.activeElement;
  const activeId = active && host.contains(active) ? active.getAttribute('data-id') : null;
  host.replaceChildren(graph);
  if (activeId) {
    const target = Array.from(host.querySelectorAll<SVGGElement>('.graph-node')).find(n => n.dataset.id === activeId)
      ?? host.querySelector<SVGGElement>('[aria-current="true"]');
    target?.focus({preventScroll:true});
  }
}
const chart = echarts.init(chartHost, undefined, {renderer:'canvas', devicePixelRatio:Math.min(window.devicePixelRatio,1.6)});
const resizeChart = new ResizeObserver(() => chart.resize());
resizeChart.observe(chartHost);

function renderChart(current: Scope, metric: Metric) {
  const points=sim.history(selection,range);
  const name=current.port ? `Port ${current.port.index} traffic` : current.device ? 'Switch traffic' : current.rack ? 'Rack traffic' : current.hall ? `${current.hall.name} traffic` : 'Campus traffic';
  text('traffic-title', name);
  text('traffic-value', flow(metric.traffic,current.port ? 2 : 1));
  text('traffic-window', `LAST 2 MIN · ${paused ? 'PAUSED' : 'LIVE'}`);
  chartHost.setAttribute('aria-label', `${name} over the last two minutes; current ${flow(metric.traffic)}`);
  lastChartPoints = points.length;
  const option: echarts.EChartsCoreOption = {
    animation:false,
    grid:{left:3,right:4,top:13,bottom:17,containLabel:false},
    tooltip:{trigger:'axis',confine:true,backgroundColor:'#fffdf7',borderColor:'#cdd3c3',
      textStyle:{fontSize:10,color:'#273429'},valueFormatter:(v: unknown)=>`${Number(v).toFixed(2)} Gb/s`},
    xAxis:{type:'category',boundaryGap:false,data:points.map(p=>clock(p.time)),
      axisTick:{show:false},axisLine:{lineStyle:{color:'#b9c1b3'}},
      axisLabel:{color:'#5e695e',fontSize:8,interval:Math.max(0,Math.ceil(points.length/4)-1),showMinLabel:true,showMaxLabel:true,margin:5}},
    yAxis:{type:'value',min:0,axisLabel:{show:false},axisTick:{show:false},splitLine:{show:false}},
    series:[{id:'traffic',name:'Traffic',type:'line',smooth:.32,showSymbol:false,
      data:points.map(p=>Number(p.traffic.toFixed(3))),lineStyle:{color:'#087d69',width:1.8},
      itemStyle:{color:'#087d69'},areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[
        {offset:0,color:'#6dc5ad88'},{offset:1,color:'#75c3ad18'}])}}]
  };
  chart.setOption(option,{lazyUpdate:false});
}

function update() {
  const current=scope(), data=sim.snapshot(selection);
  renderScope(current,data);
  renderDevice(current);
  renderIncidents();
  renderTopology(current);
  renderChart(current,data);
  scene?.updateMetrics();
}
function scenario(action: IncidentType | 'recover') {
  const id=scenarioDevice.value;
  const succeeded=action === 'recover' ? sim.recover(id) : sim.incident(id,action);
  if (!succeeded) return;
  // Preserve a selected port of the injected switch rather than resetting
  // its context and chart on every state edit.
  select(scope().device?.id===id?selection:id,false);
  announce(`${id}: ${action === 'recover' ? 'recovered' : titleOf(action)}`);
}
function togglePause() {
  paused=!paused;
  const el=$('pause');
  el.setAttribute('aria-pressed',String(paused));
  el.textContent=paused ? 'Resume' : 'Pause';
  el.title=paused ? 'Resume the telemetry simulation' : 'Pause the telemetry simulation';
  scene?.setPaused(paused);
  update();
  announce(paused ? 'Simulation paused' : 'Simulation resumed');
}
for (const hall of sim.halls) {
  const group=document.createElement('optgroup');
  group.label=hall.name;
  for (const rack of hall.racks) for (const device of rack.devices) group.append(new Option(device.id,device.id));
  scenarioDevice.append(group);
}
scenarioDevice.value=sim.halls[0].racks[6].devices[1].id;
scenarioDevice.addEventListener('change', renderIncidents);
$('simulate-congestion').addEventListener('click',()=>scenario('congestion'));
$('simulate-offline').addEventListener('click',()=>scenario('offline'));
$('simulate-recover').addEventListener('click',()=>scenario('recover'));
$('pause').addEventListener('click',togglePause);
$('home').addEventListener('click',()=>{setMode('overview');select('all')});
$('close-device').addEventListener('click',()=>select(scope().rack?.id ?? 'all'));
$('close-incidents').addEventListener('click',()=>setMode(sceneAvailable() ? 'overview' : 'network'));
$('zoom-in').addEventListener('click',()=>scene?.zoomBy(1.18));
$('zoom-out').addEventListener('click',()=>scene?.zoomBy(1/1.18));
$('reset-view').addEventListener('click',()=>scene?.reset());
document.querySelectorAll<HTMLButtonElement>('.view-tabs button').forEach(el=>el.addEventListener('click',()=>setMode(el.dataset.mode as Mode)));
document.querySelectorAll<HTMLButtonElement>('#depth-controls button').forEach(el=>el.addEventListener('click',()=>select(levelTarget(el.dataset.level as Level,scope()))));
compactLayout.addEventListener('change',()=>renderTopology(scope()));

try {
  scene=createScene($('canvas-host'),$('labels'),sim,select,(lost) => {
    sceneLost = lost;
    applyMode();
    graphSignature = '';
    update();
    announce(lost ? '3D temporarily unavailable. Network topology remains interactive.' : '3D rendering restored.');
  });
} catch (error) {
  console.info('3D unavailable. Using interactive topology.',error);
  $('canvas-host').replaceChildren();
  $('labels').replaceChildren();
}
applyMode();
renderLocation(scope());
renderScopeNavigation(scope());
renderDepth(scope());
placePanels(scope());
update();
setInterval(()=>{if(!paused&&!document.hidden){sim.tick();update()}},2000);

const qa = () => ({
  selection, mode, level:scope().level, paused, time:sim.time, range,
  renderer:doc.dataset.renderer,
  snapshot:sim.snapshot('all'), detail:sim.snapshot(selection),
  alerts:sim.alerts(), ports:scope().device ? sim.ports(scope().device!.id) : [],
  chartPoints:lastChartPoints, chartHistory:sim.history(selection,range).map(p=>({time:p.time,traffic:p.traffic,status:p.status})),
  displayedChart:(chart.getOption() as any).series?.[0]?.data??[],
  unrelated:sim.snapshot('A-R01-SW1'),scene:scene?.stats() ?? null,
});
Object.assign(window,{__atlasQA:qa});
