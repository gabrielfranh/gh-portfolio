const stable = (version) => typeof version === 'string' && /^\d+\.\d+\.\d+$/.test(version);
const compare = (left, right) => {
  const a = left.split('.').map(Number); const b = right.split('.').map(Number);
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
};

/** Resolve direct peer constraints using npm's range evaluation, not a custom semver parser. */
export async function resolveStable(names, getManifest, getVersions) {
  const latest = new Map();
  const manifestCache = new Map();
  const versionsCache = new Map();
  const manifest = async (name, version) => {
    const key = `${name}@${version}`;
    if (!manifestCache.has(key)) {
      const value = await getManifest(name, version);
      if (!stable(value?.version)) throw Error(`Non-stable version for ${key}: ${value?.version}`);
      manifestCache.set(key, value);
    }
    return manifestCache.get(key);
  };
  const versions = async (name, range) => {
    const key = `${name}@${range}`;
    if (!versionsCache.has(key)) {
      const value = await getVersions(name, range);
      versionsCache.set(key, new Set((Array.isArray(value) ? value : [value]).filter(stable)));
    }
    return versionsCache.get(key);
  };
  for (const name of names) latest.set(name, await manifest(name, 'latest'));
  let selected = new Map(latest);
  const visited = new Set();
  for (let iteration = 0; iteration < 30; iteration++) {
    const signature = JSON.stringify([...selected].map(([name, value]) => [name, value.version]));
    if (visited.has(signature)) throw Error('Peer dependency selection did not converge; manual compatibility review required.');
    visited.add(signature);
    const constraints = new Map();
    for (const [owner, value] of selected) {
      for (const [name, range] of Object.entries(value.peerDependencies || {})) {
        if (!selected.has(name)) continue; // npm checks transitive peers during installation.
        if (typeof range !== 'string') throw Error(`Invalid peer range from ${owner}: ${name}`);
        if (!constraints.has(name)) constraints.set(name, []);
        constraints.get(name).push({ owner, version: value.version, range });
      }
    }
    const next = new Map(selected);
    for (const name of names) {
      const peers = constraints.get(name) || [];
      let version = latest.get(name).version;
      if (peers.length) {
        let allowed;
        for (const peer of peers) {
          const candidates = await versions(name, peer.range);
          allowed = allowed ? new Set([...allowed].filter(value => candidates.has(value))) : new Set(candidates);
        }
        version = [...allowed].sort(compare).at(-1);
        if (!version) throw Error(`No compatible stable version of ${name}: ${peers.map(p => `${p.owner}@${p.version} requires ${p.range}`).join('; ')}`);
      }
      if (version !== selected.get(name).version) next.set(name, await manifest(name, version));
    }
    if (names.every(name => selected.get(name).version === next.get(name).version)) {
      return Object.fromEntries([...next].map(([name, value]) => [name, {
        version: value.version,
        latest: latest.get(name).version,
        requiredBy: (constraints.get(name) || []).map(p => `${p.owner}@${p.version}: ${p.range}`),
      }]));
    }
    selected = next;
  }
  throw Error('Too many peer dependency resolution iterations; manifests were not changed.');
}
