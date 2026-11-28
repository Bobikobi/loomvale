"""Second map generator: lanes whose folders name race/verb/view in a tree. Provenance of tools/art/tags-maps/*.json."""
import json,collections,re,os,sys
rows={}
for l in open('tools/kit-gen/drafts.jsonl'):
    r=json.loads(l)
    if r.get('amend'): rows[r['id']].update({k:v for k,v in r.items() if k not in('amend','id')}); continue
    rows[r['id']]=r
H=json.load(open('.scratch/drafts-leftovers/h-all.json'))
RACE={'human':'human','elf':'elf','skeleton':'skeleton','skel':'skeleton'}
VIEW={'left':'side','right':'side','side':'side','front':'front','back':'back'}
VERBS={'strike','guard','dodge','hit','fell','quarry','fish','pickup','dig','carry','throw','push','lift','jump','land','die','run','sneak','idle','walk','jog','cast','bow','chop','punch','claw','forage','talk','thrust','slash','bite','threat','kick','crouch','hitheavy','hitbehind','landhard','death'}
VNORM={'hitheavy':'hit_heavy','hitbehind':'hit_behind','landhard':'land_hard','death':'die'}
def toks(path):
    t=path.lower().replace('hit_heavy','hitheavy').replace('hit_behind','hitbehind').replace('land_hard','landhard')
    out=[]
    for w in re.split(r'[^a-z0-9]+',t):
        w=re.sub(r'\d+$','',w)
        if w: out.append(w)
    return out
def parse_generic(rel,skip=()):
    ts=[w for w in toks(rel) if w not in skip]
    b={RACE[w] for w in ts if w in RACE}; v={VNORM.get(w,w) for w in ts if w in VERBS}; w_={VIEW[w] for w in ts if w in VIEW}
    o={}
    if len(b)==1:o['subject']=next(iter(b))
    if len(v)==1:o['verb']=next(iter(v))
    if len(w_)==1:o['view']=next(iter(w_))
    return o
def combine(votes):
    out={}
    for f in ('subject','verb','view'):
        vals={v[f] for v in votes if f in v}
        if len(vals)==1: out[f]=vals.pop()
    return out
def build(labels,parse,rule,note,fname,rootkey='.scratch/',pick=None):
    groups=collections.defaultdict(list);st=collections.Counter()
    for r in rows.values():
        if r.get('removed') or not any(s['label'] in labels for s in r['sources']):continue
        paths=H.get(r['id'],[])
        if pick: paths=[p for p in paths if pick in p]
        votes=[]
        for p in paths:
            rel=os.path.dirname(p.split(rootkey,1)[1]) if rootkey in p else ''
            v=parse(rel,p)
            if v: votes.append(v)
        if not votes: st['none']+=1;continue
        t=combine(votes)
        if not t: st['conflict']+=1;continue
        st['mapped']+=1
        groups['|'.join(t.get(f,'') for f in ('subject','verb','view'))].append(r['id'])
    print(rule,dict(st),{k:len(v) for k,v in sorted(groups.items(),key=lambda x:-len(x[1]))[:6]})
    json.dump({'rule':rule,'labels':sorted(labels),'note':note,'tags':{k:sorted(v) for k,v in sorted(groups.items())}},open(f'tools/art/tags-maps/{fname}.json','w'),indent=0)
if __name__=='__main__':
    # routes trial 762: the human felling a tree, left view (brief.md: the test motion of every route); stances and the page are not that motion
    def p762(rel,p):
        if 'trial-anim-routes' not in p: return None
        if re.search(r'stance|ref_big|page',p): return None
        return {'subject':'human','verb':'fell','view':'side'}
    build({'anim-routes routes trial 762'},p762,'routes-trial-762-brief','The trial lane brief (trial-anim-routes/.scratch/brief.md): the test motion of every route is the HUMAN felling a tree, LEFT view. Stance and reference pictures and the page screenshots are left out.','routes-trial-762')
    skip={'set','pilot','raw','hat','out','keep','final'}
    def pclo(rel,p):
        if 'feat-clothing-sets-art' not in p: return None
        o=parse_generic(rel)
        if 'pilot' in rel and 'fell' in rel and 'subject' not in o: o['subject']='human'  # pilot (a) = fell-left of core/hardened-leathers, human (STATE.md of the clothing lane)
        return o
    build({'clothing-sets-772 pixen edits'},pclo,'clothing-sets-folders','The clothing lane folders .scratch/keep-2026-11-22/... and set/<race>/<verb>-<view>: race, verb and view in the path. The pilot fell-left-a is the human in the hardened leathers (the lane STATE).','clothing-sets-772-folders')
    def pelf(rel,p):
        if 'art-elf-slim' not in p or re.search(r'buildings|city|effect',rel): return None
        return parse_generic(rel)
    build({'wt-art-elf-slim-set','wt-art-elf-slim-pixellab','wt-art-elf-slim-gemini','chatgpt-2026-11-02','chatgpt-2026-11-02-b','chatgpt-2026-11-02-c','chatgpt-2026-11-02-d'},pelf,'elf-slim-folders','The elf-slim lane folders (art-elf-slim/.scratch/set/<race>/<verb>-<view>, pixellab/elf-slim-N/<verb>, gpt-chats/...): race, verb and view only where a folder word says it. A folder with no such word leaves the field unknown.','elf-slim-folders')
    def pkept(rel,p):
        if 'feat-figure-moves' not in p or 'keep-2026-11-28' not in p: return None
        o=parse_generic(rel)
        if re.search(r'set-bare-wave1|set-first-takes',rel) and 'subject' not in o: o['subject']='human'  # human wave 1 (STATE.md: the bare run/die/hit_heavy kept in bare-moves and set-bare-wave1)
        return o
    build({'figure-moves-kept','figure-moves-pixminimax'},pkept,'figure-moves-kept-folders','.scratch/keep-2026-11-28/set-bare-wave1, set-first-takes, bare-moves: the human wave 1 takes; the folder names verb and view.','figure-moves-kept')
