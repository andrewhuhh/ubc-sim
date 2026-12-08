import re
p='src/buildings/buildings.js'; s=open(p).read()
def rep(a,b):
    global s
    assert a in s, a
    s=s.replace(a,b,1)
fc = s.index('function* finishCell')
head, tail = s[:fc], s[fc:]
L=head.split('\n'); out=[]
for i,l in enumerate(L):
    if re.search(r'(^|[\s;{)])yield;', l):
        l=re.sub(r'(^|[\s;{)])yield;', lambda m: m.group(1)+"{ globalThis.__Y = 'b%d'; yield; }"%(i+1), l)
    out.append(l)
s='\n'.join(out)+tail
rep("const NEAR = 2;","const NEAR = 2; const __T = (globalThis.__bs ||= []); const __t = (label, f) => { const t = performance.now(); try { return f(); } finally { __T.push([t, performance.now() - t, label.startsWith('build') ? label + '>' + globalThis.__Y : label]); } };")
rep("        if (buildStep(job)) job.finish = finishCell(job);","        { const rec = job.recs[job.i]; if (__t('build:' + rec.style + ':' + rec.b.id + ':' + (job.run ? globalThis.__Y : 'start'), () => buildStep(job))) job.finish = finishCell(job); }")
rep("        if ((step = job.finish.next()).done) {","        step = __t('fin:' + k, () => job.finish.next());\n        if (step.done) {")
rep("      if (!collide(k, c, B)) ready = false;\n      for (const n of near) if (!place(n, k, c[n.key], B)) ready = false;","      if (!__t('collide', () => collide(k, c, B))) ready = false;\n      for (const n of near) if (!__t('place:' + n.key, () => place(n, k, c[n.key], B))) ready = false;")
rep("    if (ready) commit();\n  };","    if (ready) __t('commit', commit);\n  };")
rep("      tidy(B);\n    },","      __t('tidy', () => tidy(B)); __T.push([performance.now(), 0, 'end']);\n    },")
open(p,'w').write(s)
p='src/buildings/houses.js'; s=open(p).read(); L=s.split('\n'); out=[]
for i,l in enumerate(L):
    if 'function* buildHouse' in s and re.search(r'(^|[\s;{)])yield;', l):
        l=re.sub(r'(^|[\s;{)])yield;', lambda m: m.group(1)+"{ globalThis.__Y = 'h%d'; yield; }"%(i+1), l)
    out.append(l)
open(p,'w').write('\n'.join(out))
