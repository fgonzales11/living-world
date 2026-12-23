# What the bulk of a heap is, and who holds it: python3 heap-big.py heap.heapsnapshot [how many, default 40] [least KB, default 256]
# (walk-check.mjs --snapshot=file writes the snapshot.) Every object of the least size and more is listed with its size and the chain of names from the root,
# and the same chains are summed with the numbers taken out, so that a hundred pictures of one kind make one line.
import json, sys, collections, re
snap = json.load(open(sys.argv[1])); top = int(sys.argv[2]) if len(sys.argv) > 2 else 40; least = (int(sys.argv[3]) if len(sys.argv) > 3 else 256) * 1024
meta = snap['snapshot']['meta']; NF = meta['node_fields']; EF = meta['edge_fields']; nodes = snap['nodes']; edges = snap['edges']; strings = snap['strings']
nf, ef = len(NF), len(EF); N_NAME, N_EDGES, N_TYPE, N_SIZE = NF.index('name'), NF.index('edge_count'), NF.index('type'), NF.index('self_size'); E_TYPE, E_NAME, E_TO = EF.index('type'), EF.index('name_or_index'), EF.index('to_node')
etypes = meta['edge_types'][0]; ntypes = meta['node_types'][0]; count = len(nodes) // nf
first = [0] * (count + 1); e = 0
for i in range(count): first[i] = e; e += nodes[i * nf + N_EDGES] * ef
first[count] = e
parent = {0: None}; queue = collections.deque([0])
while queue:
    i = queue.popleft()
    for k in range(first[i], first[i + 1], ef):
        t = etypes[edges[k + E_TYPE]]
        if t in ('weak', 'shortcut'): continue
        name = strings[edges[k + E_NAME]] if t != 'element' and t != 'hidden' else '[]'
        if 'part of key' in name: continue
        j = edges[k + E_TO] // nf
        if j not in parent: parent[j] = (i, name); queue.append(j)
def chain(i, most=9):
    out = []
    while parent.get(i) and len(out) < most: i, name = parent[i]; out.append(name[:28])
    return '.'.join(reversed(out))
total = sum(nodes[i * nf + N_SIZE] for i in range(count)); big = [(nodes[i * nf + N_SIZE], i) for i in range(count) if nodes[i * nf + N_SIZE] >= least]
print(f'{total / 1048576:.0f} MB in all, {sum(s for s, _ in big) / 1048576:.0f} MB of it in {len(big)} objects of {least // 1024} KB and more; not reached from the root: {sum(s for s, i in big if i not in parent) / 1048576:.0f} MB')
kinds = collections.Counter(); n = collections.Counter()
for s, i in big: k = re.sub(r'\d+', '#', chain(i)) if i in parent else '(not reached)'; kinds[k] += s; n[k] += 1
print('by who holds them:'); [print(f'  {s / 1048576:7.1f} MB x{n[k]:<4} {k}') for k, s in kinds.most_common(top)]
