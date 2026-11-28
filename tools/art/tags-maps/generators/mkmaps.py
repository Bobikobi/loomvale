"""Generate tools/art/tags-maps/*.json from lane folders. Run once; the maps are committed, this script is the provenance."""
import json,collections,re,os,sys
rows={}
for l in open('tools/kit-gen/drafts.jsonl'):
    r=json.loads(l)
    if r.get('amend'): rows[r['id']].update({k:v for k,v in r.items() if k not in('amend','id')}); continue
    rows[r['id']]=r
VIEW={'left':'side','right':'side','front':'front','back':'back'}
def combine(votes):
    out={}
    for f in ('subject','verb','view'):
        vals={v[f] for v in votes if f in v}
        if len(vals)==1: out[f]=vals.pop()
    return out
def build(label,H,parse,rule,note):
    groups=collections.defaultdict(list);stats=collections.Counter();unparsed=collections.Counter()
    for r in rows.values():
        if r.get('removed') or not any(s['label']==label for s in r['sources']):continue
        stats['drafts']+=1
        votes=[]
        for p in H.get(r['id'],[]):
            v=parse(p)
            if v: votes.append(v)
            else: unparsed[os.path.dirname(p)[-70:]]+=1
        if not votes: stats['no-path']+=1; continue
        t=combine(votes)
        for f in ('subject','verb','view'):
            if f not in t: stats['conflict-'+f]+=1
        if not t: continue
        stats['mapped']+=1
        groups['|'.join(t.get(f,'') for f in ('subject','verb','view'))].append(r['id'])
    print(rule,dict(stats)); print(' unparsed sample',unparsed.most_common(4))
    return {'rule':rule,'label':label,'note':note,'tags':{k:sorted(v) for k,v in sorted(groups.items())}}
# ---- work clips 771
Hw=json.load(open('.scratch/drafts-leftovers/h-workclips.json'))
def parse_wc(p):
    if '/work/clips/' not in p: return None
    f=p.split('/work/clips/')[1].split('/')[0]
    m=re.match(r'^(human|elf|skeleton)-([a-z_]+?)-(left|front|back)(-[a-z0-9]+)?$',f)
    if not m: return None
    return {'subject':m[1],'verb':m[2],'view':VIEW[m[3]]}
os.makedirs('tools/art/tags-maps',exist_ok=True)
m=build('anim-routes work clips 771',Hw,parse_wc,'work-clips-771-folders','The lane folder .scratch/work/clips/<race>-<verb>-<view>[-s202|-ax]/ that held the picture (frames/, take/, out_N/), found by the picture hash. A picture that sits in folders of different clips (the shared stance frame) leaves the disagreeing field unknown.')
json.dump(m,open('tools/art/tags-maps/work-clips-771.json','w'),indent=0)
# ---- figure moves
Hf=json.load(open('.scratch/drafts-leftovers/h-fm.json'))
VERBS={'hh':'hit_heavy','hb':'hit_behind','landhard':'land_hard'}
PREF={'bhuman':'human','belf':'elf','d':'human','e':'elf','':'human'}
def parse_fm(p):
    if '/figure-moves/jobs/' not in p: return None
    parts=p.split('/figure-moves/jobs/')[1].split('/')
    if len(parts)<2 or parts[1]=='contact.png': return None
    job=parts[0]
    m=re.match(r'^(bhuman|belf|gem-elf|gpt-elf|d|e|)-?(die|dig|down|hb|hh|idle|jump|landhard|land|run|sneak|walk|jog)-(left|front|back)(-[a-z0-9]+)*$',job)
    if not m:
        m=re.match(r'^(bhuman|belf|d|e)(die|dig|down|hb|hh|idle|jump|landhard|land|run|sneak|walk)-(left|front|back)(-[a-z0-9]+)*$',job)
    if not m: return None
    pre=m[1].replace('gem-elf','elf').replace('gpt-elf','elf')
    race='elf' if pre in('belf','elf','e') else 'human'
    return {'subject':race,'verb':VERBS.get(m[2],m[2]),'view':VIEW[m[3]]}
m=build('figure-moves-pixminimax',Hf,parse_fm,'figure-moves-jobs','The PixelLab job folder .scratch/figure-moves/jobs/<job>/out/ that held the frame, found by the picture hash. Job names: b<race> = bare B body, d = dressed human, e = elf, none = human; hh = hit_heavy, hb = hit_behind. Contact sheets are not mapped.')
json.dump(m,open('tools/art/tags-maps/figure-moves-jobs.json','w'),indent=0)
