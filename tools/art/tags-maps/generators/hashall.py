import hashlib,json,os,sys
out={}
roots=[os.path.expanduser('~/Projects/GAME/.scratch')]+[os.path.join('/mnt/data/GAME.worktrees',d,'.scratch') for d in sorted(os.listdir('/mnt/data/GAME.worktrees'))]
for root in roots:
    for dp,dn,fn in os.walk(root):
        if '/node_modules' in dp or '/.git' in dp: continue
        for f in fn:
            if f.lower().endswith(('.png','.jpg','.jpeg','.webp')):
                p=os.path.join(dp,f)
                try:
                    if os.path.getsize(p)>40_000_000 or os.path.islink(p): continue
                    h=hashlib.sha256(open(p,'rb').read()).hexdigest()[:16]
                except Exception: continue
                out.setdefault(h,[]).append(p)
    print(root,len(out),flush=True)
json.dump(out,open(sys.argv[1],'w'))
print('DONE',len(out))
