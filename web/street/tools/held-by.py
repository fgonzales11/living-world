# Who holds an object that should have been collected: python3 held-by.py heap.heapsnapshot [property name, default __leakMark | @id of a node, as a chain names it]
# walk-check.mjs --snapshot=file marks the first town's ground with that property; this prints the shortest chain of references from a root to its owner.
import json, sys, collections
snap = json.load(open(sys.argv[1])); mark = sys.argv[2] if len(sys.argv) > 2 else '__leakMark'
meta = snap['snapshot']['meta']; NF = meta['node_fields']; EF = meta['edge_fields']; nodes = snap['nodes']; edges = snap['edges']; strings = snap['strings']
n_fields, e_fields = len(NF), len(EF); N_NAME, N_EDGES, N_TYPE = NF.index('name'), NF.index('edge_count'), NF.index('type'); E_TYPE, E_NAME, E_TO = EF.index('type'), EF.index('name_or_index'), EF.index('to_node')
etypes = meta['edge_types'][0]; ntypes = meta['node_types'][0]; count = len(nodes) // n_fields
first = [0] * (count + 1); e = 0
for i in range(count): first[i] = e; e += nodes[i * n_fields + N_EDGES] * e_fields
first[count] = e
target = None; parent = {0: None}; queue = collections.deque([0])                 # breadth first from the root, over everything but weak references
def label(i): return f"{ntypes[nodes[i * n_fields + N_TYPE]]} {strings[nodes[i * n_fields + N_NAME]][:60]}"
N_ID = NF.index('id'); want = int(mark[1:]) if mark.startswith('@') else None
while queue and target is None:
    i = queue.popleft()
    if want is not None and nodes[i * n_fields + N_ID] == want: target = i; break
    for k in range(first[i], first[i + 1], e_fields):
        t = etypes[edges[k + E_TYPE]]
        if t in ('weak', 'shortcut'): continue
        name = strings[edges[k + E_NAME]] if t in ('property', 'internal', 'context', 'hidden') and isinstance(edges[k + E_NAME], int) and t != 'hidden' else str(edges[k + E_NAME])
        if 'part of key' in name: continue                                  # (a WeakMap's value lives only while its key does: not a hold of its own)
        if t == 'property' and name == mark: target = i; break
        j = edges[k + E_TO] // n_fields
        if j not in parent: parent[j] = (i, t, name); queue.append(j)
if target is None: print('nothing holds an object with', mark); sys.exit(0)
path = []; i = target
while parent[i]: p, t, name = parent[i]; path.append(f"  .{name} ({t}) -> {label(i)}"); i = p
print('held by, from the root:'); print('\n'.join(reversed(path)))
