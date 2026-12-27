export type MapMarker = { id: string; lat: number; lng: number; color: string; label: string; icon?: string };
export type MapData = { markers: MapMarker[]; line?: [number, number][]; pin?: { lat: number; lng: number } | null; center?: { lat: number; lng: number } };

/** Leaflet + free OpenStreetMap tiles. Receives updates via window.update(data); reports pin moves via postMessage. */
export const MAP_HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{margin:0;height:100%;width:100%;background:#E6F2F0}.lbl{background:#fff;border-radius:8px;padding:2px 6px;font:600 11px sans-serif;box-shadow:0 1px 3px rgba(0,0,0,.25);white-space:nowrap}</style></head>
<body><div id="m"></div><script>
var map=L.map('m',{zoomControl:true,attributionControl:true}).setView([28.6139,77.209],13);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
var layer=L.layerGroup().addTo(map),pin=null,fitted=false;
function send(o){var s=JSON.stringify(o);if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(s)}else{window.parent.postMessage(s,'*')}}
function dot(c){return L.divIcon({className:'',html:'<div style="width:18px;height:18px;border-radius:9px;background:'+c+';border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>',iconSize:[18,18],iconAnchor:[9,9]})}
window.update=function(d){if(typeof d==='string'){try{d=JSON.parse(d)}catch(e){return}}layer.clearLayers();var pts=[];
(d.markers||[]).forEach(function(m){L.marker([m.lat,m.lng],{icon:dot(m.color)}).addTo(layer).bindTooltip(m.label,{permanent:true,direction:'top',offset:[0,-10],className:'lbl'});pts.push([m.lat,m.lng])});
if(d.line&&d.line.length>1){L.polyline(d.line,{color:'#0F8B80',weight:5,opacity:.8,dashArray:'8 8'}).addTo(layer)}
if(d.pin){if(!pin){pin=L.marker([d.pin.lat,d.pin.lng],{draggable:true,icon:dot('#DC2626')}).addTo(map);pin.on('dragend',function(){var p=pin.getLatLng();send({type:'pin',lat:p.lat,lng:p.lng})});map.on('click',function(e){pin.setLatLng(e.latlng);send({type:'pin',lat:e.latlng.lat,lng:e.latlng.lng})})}pts.push([d.pin.lat,d.pin.lng]);if(!fitted){map.setView([d.pin.lat,d.pin.lng],16);fitted=true}}
else if(!fitted){if(pts.length>1){map.fitBounds(pts,{padding:[40,40],maxZoom:15});fitted=true}else if(pts.length===1){map.setView(pts[0],15);fitted=true}else if(d.center){map.setView([d.center.lat,d.center.lng],12)}}};
window.addEventListener('message',function(e){if(e.data&&typeof e.data==='object'&&!e.data.type){window.update(e.data)}});
send({type:'ready'});
</script></body></html>`;
