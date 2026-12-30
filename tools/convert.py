"""roads.osm + scenery.osm -> data/map.js.  usage: python -I convert.py roads.osm scenery.osm out.js"""
import sys, json, math, heapq, collections
import xml.etree.ElementTree as ET
LAT0, LON0 = 19.125, 72.935
def xz(lat, lon): return (round((lon-LON0)*105200, 1), round(-(lat-LAT0)*111320, 1))
# outline traced from the marked screenshot (pixels)
PX=[(560,18),(595,13),(670,35),(720,70),(800,118),(812,160),(838,180),(852,262),(900,283),(878,400),(835,500),(770,660),(730,800),(722,930),(695,1003),(718,1025),(650,1070),(540,1085),(520,1075),(465,1000),(440,958),(330,1050),(195,1132),(90,1108),(25,1100),(20,1050),(112,1025),(78,1035),(44,1002),(60,960),(295,718),(330,665),(400,540),(403,515),(382,460),(470,200),(530,75)]
def px(x,y): return xz(19.0865+(905-y)*0.000116, 72.8890+(x-130)*0.000123)
POLY=[px(*p) for p in PX]
def inside(x,z):
    c=False; j=len(POLY)-1
    for i in range(len(POLY)):
        xi,zi=POLY[i]; xj,zj=POLY[j]
        if (zi>z)!=(zj>z) and x<(xj-xi)*(z-zi)/(zj-zi)+xi: c=not c
        j=i
    return c
def load(p):
    r=ET.parse(p).getroot()
    nodes={n.get('id'):xz(float(n.get('lat')),float(n.get('lon'))) for n in r.findall('node')}
    ways=[({t.get('k'):t.get('v') for t in w.findall('tag')},[n.get('ref') for n in w.findall('nd')]) for w in r.findall('way')]
    st=[]
    for n in r.findall('node'):
        t={t.get('k'):t.get('v') for t in n.findall('tag')}
        if t.get('railway')=='station': st.append((t.get('name:en') or t.get('name'),nodes[n.get('id')],t.get('station')))
    return nodes,ways,st
nodes,rways,stations=load(sys.argv[1]); snodes,sways,_=load(sys.argv[2])
W={'motorway':14,'trunk':13,'primary':12,'secondary':10,'tertiary':9,'residential':7,'unclassified':7,'living_street':6,'service':5,'motorway_link':8,'trunk_link':8,'primary_link':8,'secondary_link':7,'tertiary_link':7}
# ---- roads
segs=[]; cut=set()
for t,nd in rways:
    h=t.get('highway')
    if h not in W or t.get('access')=='no': continue
    w=W[h]; ow=t.get('oneway'); o=1 if ow=='yes' or t.get('junction')=='roundabout' or (h=='motorway' and ow!='no') else 0
    if ow=='-1': nd=nd[::-1]; o=1
    if 'lanes' in t:
        try: w=max(w if not o else 4, min(18,int(t['lanes'])*3.3))
        except ValueError: pass
    elif o and h not in('service',): w=max(6,w*0.75)
    try: layer=int(t.get('layer','0'))
    except ValueError: layer=0
    br=max(1,layer) if t.get('bridge') not in (None,'no') else 0
    for a,b in zip(nd,nd[1:]):
        pa,pb=nodes[a],nodes[b]
        if inside((pa[0]+pb[0])/2,(pa[1]+pb[1])/2): segs.append((a,b,round(w,1),o,h,br,t.get('name:en') or t.get('name') or ''))
        elif h!='service': cut.update((a,b))
# ---- flyover heights: deck nodes get full height, neighbours ramp down at <= 7%
adj=collections.defaultdict(list); gadj=collections.defaultdict(set)
for a,b,w,o,h,br,n in segs:
    d=math.dist(nodes[a],nodes[b]); adj[a].append((b,d)); adj[b].append((a,d)); gadj[a].add(br); gadj[b].add(br)
H={}
for n,s in gadj.items():
    if s and min(s)>0: H[n]=6.0*min(min(s),3)
q=[(-v,n) for n,v in H.items()]; heapq.heapify(q)
while q:
    v,n=heapq.heappop(q); v=-v
    if v<H.get(n,0): continue
    for m,d in adj[n]:
        nv=v-0.07*d
        if nv>H.get(m,0)+0.05: H[m]=nv; heapq.heappush(q,(-nv,m))
idx={}; N=[]
def nid(n):
    if n not in idx: idx[n]=len(N); N.append([nodes[n][0],nodes[n][1],round(H.get(n,0),1)])
    return idx[n]
names=['']; nm={'':0}
types={'service':0,'residential':1,'unclassified':1,'living_street':1}
S=[]
for a,b,w,o,h,br,n in segs:
    if n not in nm: nm[n]=len(names); names.append(n)
    S.append([nid(a),nid(b),w,o,types.get(h,2),nm[n]])
barr=[]
for n in cut:
    if n in idx and len(adj[n])==1:
        m=adj[n][0][0]; a=nodes[m]; b=nodes[n]
        barr.append([b[0],b[1],round(H.get(n,0),1),round(math.atan2(b[0]-a[0],b[1]-a[1]),2)])
# ---- scenery
B=[]; water=[]; green=[]; streams=[]
for t,nd in sways:
    p=[snodes[n] for n in nd]
    if len(p)<2 or not any(inside(*q) for q in p[::max(1,len(p)//8)]): continue
    flat=[c for q in p for c in q]
    if 'building' in t and len(p)>3:
        area=abs(sum(p[i][0]*p[i+1][1]-p[i+1][0]*p[i][1] for i in range(len(p)-1)))/2
        if area<25: continue
        try: h=float(t['height'].split()[0])
        except (KeyError,ValueError):
            try: h=float(t['building:levels'])*3.2
            except (KeyError,ValueError):
                r=(int(nd[0])%97)/97   # guessed height, stable per building
                h=(6+r*10) if area<120 else (10+r*38) if area<900 else (8+r*24)
        B.append([round(h,1),flat[:-2]])
    elif t.get('natural')=='water' and len(p)>3: water.append(flat)
    elif t.get('natural') in('wood','wetland','scrub','mangrove','grassland') and len(p)>3: green.append(flat)
    elif 'waterway' in t: streams.append(flat)
# ---- rails + train paths
rails=[]; metro=[]; G=collections.defaultdict(list); MG=collections.defaultdict(list)
for t,nd in rways:
    k=t.get('railway')
    if k not in('rail','subway'): continue
    p=[nodes[n] for n in nd]
    if any(inside(*q) for q in p): (rails if k=='rail' else metro).append([c for q in p for c in q])
    if t.get('service'): continue
    g=G if k=='rail' else MG
    for a,b in zip(nd,nd[1:]):
        d=math.dist(nodes[a],nodes[b]); g[a].append((b,d,t.get('name',''))); g[b].append((a,d,t.get('name','')))
def near(g,lat,lon,key=''):
    p=xz(lat,lon)
    c=[n for n in g if any(key in e[2] for e in g[n])] or list(g)
    return min(c,key=lambda n:math.dist(nodes[n],p))
def path(g,s,e,pref,used):
    D={s:0}; P={}; q=[(0,s)]
    while q:
        d,n=heapq.heappop(q)
        if n==e: break
        if d>D[n]: continue
        for m,l,name in g[n]:
            c=l*(1 if pref in name else 2.5)*(25 if frozenset((n,m)) in used else 1)
            if d+c<D.get(m,1e18): D[m]=d+c; P[m]=n; heapq.heappush(q,(d+c,m))
    if e not in P: return None
    out=[e]
    while out[-1]!=s: out.append(P[out[-1]])
    for a,b in zip(out,out[1:]): used.add(frozenset((a,b)))
    return [c for n in out[::-1] for c in nodes[n]]
seen=set(); main=set()
for n0 in G:
    if n0 in seen: continue
    st=[n0]; seen.add(n0); comp=[n0]
    while st:
        x=st.pop()
        for m,_,_ in G[x]:
            if m not in seen: seen.add(m); st.append(m); comp.append(m)
    if len(comp)>len(main): main=set(comp)
def nearmain(lat,lon): p=xz(lat,lon); return min((n for n in main if any('Central' in e[2] for e in G[n])),key=lambda n:math.dist(nodes[n],p))
# one path per physical track: try every start/end pair near both ends, keep the least overlapping
def ends(lat,lon):
    p=xz(lat,lon); return sorted((n for n in main if math.dist(nodes[n],p)<260),key=lambda n:math.dist(nodes[n],p))[:40]
def run(s0):
    D={s0:0}; P={}; q=[(0,s0)]
    while q:
        d,n=heapq.heappop(q)
        if d>D[n]: continue
        for m2,l,_ in G[n]:
            if d+l<D.get(m2,1e18): D[m2]=d+l; P[m2]=n; heapq.heappush(q,(d+l,m2))
    return D,P
cands=[]; E=ends(19.1807,72.9654)
for s0 in ends(19.0645,72.8783):
    D,P=run(s0)
    for e in E:
        if e in D and D[e]<23000:
            out=[e]
            while out[-1]!=s0: out.append(P[out[-1]])
            cands.append((D[e],out[::-1]))
chosen=[]; cov=set()
for i in range(4):
    if not cands: break
    best=min(cands,key=lambda c:(round(len(set(c[1])&cov)/len(c[1]),1),c[0]))
    if chosen and len(set(best[1])&cov)/len(best[1])>0.5: break
    chosen.append(best[1]); cov|=set(best[1])
def lateral(r): return sum(nodes[n][0] for n in r)/len(r)
chosen.sort(key=lateral)
trains=[['slow' if i<(len(chosen)+1)//2 else 'fast',[c for n in r for c in nodes[n]]] for i,r in enumerate(chosen)]
ST=['Kurla','Vidyavihar','Ghatkopar','Vikhroli','Kanjur Marg','Bhandup','Nahur','Mulund']
sta=[[n,p[0],p[1]] for n,p,k in stations if n in ST]
m=None; seen=set(); best=[]
for n0 in MG:
    if n0 in seen: continue
    st=[n0]; seen.add(n0); comp=[n0]
    while st:
        x=st.pop()
        for n2,_,_ in MG[x]:
            if n2 not in seen: seen.add(n2); st.append(n2); comp.append(n2)
    cand=[n for n in comp if inside(*nodes[n])]
    if cand and min(math.dist(nodes[n],xz(19.0862,72.9085)) for n in cand)<600 and len(cand)>len(best): best=cand
if best:
    a=min(best,key=lambda n:math.dist(nodes[n],xz(19.0862,72.9085))); far=max(best,key=lambda n:math.dist(nodes[n],nodes[a]))
    m=path(MG,a,far,'Metro',set())
data=dict(nodes=N,segs=S,names=names,barr=barr,bld=B,water=water,green=green,streams=streams,rails=rails,metro=metro,metroPath=m,trains=trains,stations=sta,poly=POLY,
  start=xz(19.1745,72.9440),college=xz(19.0729,72.8996))
open(sys.argv[3],'w').write('window.MAP='+json.dumps(data,separators=(',',':'),ensure_ascii=False)+';')
print('segs',len(S),'bld',len(B),'water',len(water),'green',len(green),'trains',[(k,len(r)//2) for k,r in trains],'sta',len(sta),'metro',m and len(m)//2,'barr',len(barr))
