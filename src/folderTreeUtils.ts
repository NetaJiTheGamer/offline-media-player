export interface DiskFolderMediaLike {
  path: string;
  kind: "video" | "audio";
}

export interface DiskFolderNode {
  path: string;
  name: string;
  parentPath: string | null;
  directCount: number;
  totalCount: number;
  audioCount: number;
  videoCount: number;
  children: DiskFolderNode[];
}

export function normalizeFsPath(p: string): string {
  return p.replace(/\//g, "\\").replace(/\\+$/, "");
}

function getSep(rootDir: string): string {
  return rootDir.includes("/") && !rootDir.includes("\\") ? "/" : "\\";
}

function splitParts(p: string): string[] {
  return p.split(/[\\/]+/).filter(Boolean);
}

export function buildDiskFolderTrees<T extends DiskFolderMediaLike>(
  rootDirs: string[],
  mediaFiles: T[]
): DiskFolderNode[] {
  const roots: DiskFolderNode[] = [];
  const seenRoots = new Set<string>();

  for (const rawRoot of rootDirs) {
    const cleanRoot = normalizeFsPath(rawRoot);
    if (!cleanRoot) continue;
    const rootLow = cleanRoot.toLowerCase();
    if (seenRoots.has(rootLow)) continue;
    seenRoots.add(rootLow);

    const sep = getSep(rawRoot);
    const rootParts = splitParts(cleanRoot);
    const rootName = rootParts[rootParts.length - 1] || cleanRoot;

    const nodeMap = new Map<string, DiskFolderNode>();
    const rootNode: DiskFolderNode = {
      path: cleanRoot,
      name: rootName,
      parentPath: null,
      directCount: 0,
      totalCount: 0,
      audioCount: 0,
      videoCount: 0,
      children: [],
    };
    nodeMap.set(rootLow, rootNode);

    for (const file of mediaFiles) {
      const cleanFile = normalizeFsPath(file.path);
      const fileLow = cleanFile.toLowerCase();
      if (!fileLow.startsWith(rootLow + "\\") && !fileLow.startsWith(rootLow + "/")) {
        continue;
      }
      const rel = cleanFile.slice(cleanRoot.length).replace(/^[\\/]+/, "");
      const relParts = splitParts(rel);
      if (relParts.length === 0) continue;

      // Directory segments exclude the filename itself
      const dirParts = relParts.slice(0, -1);
      rootNode.totalCount += 1;
      if (file.kind === "audio") rootNode.audioCount += 1;
      else rootNode.videoCount += 1;

      if (dirParts.length === 0) {
        rootNode.directCount += 1;
        continue;
      }

      let curPath = cleanRoot;
      let parentNode = rootNode;

      for (let i = 0; i < dirParts.length; i++) {
        const seg = dirParts[i];
        curPath = `${curPath}${sep}${seg}`;
        const curLow = curPath.toLowerCase();
        let child = nodeMap.get(curLow);
        if (!child) {
          child = {
            path: curPath,
            name: seg,
            parentPath: parentNode.path,
            directCount: 0,
            totalCount: 0,
            audioCount: 0,
            videoCount: 0,
            children: [],
          };
          nodeMap.set(curLow, child);
          parentNode.children.push(child);
        }
        child.totalCount += 1;
        if (file.kind === "audio") child.audioCount += 1;
        else child.videoCount += 1;
        if (i === dirParts.length - 1) {
          child.directCount += 1;
        }
        parentNode = child;
      }
    }

    const sortChildrenRecursive = (node: DiskFolderNode) => {
      node.children.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
      );
      node.children.forEach(sortChildrenRecursive);
    };
    sortChildrenRecursive(rootNode);
    roots.push(rootNode);
  }

  return roots;
}

export function isPathInsideDir(filePath: string, dirPath: string): boolean {
  const f = normalizeFsPath(filePath).toLowerCase();
  const d = normalizeFsPath(dirPath).toLowerCase();
  return f.startsWith(d + "\\") || f.startsWith(d + "/");
}

export function getParentDiskDir(dirPath: string, rootDirs: string[]): string | null {
  const clean = normalizeFsPath(dirPath);
  const low = clean.toLowerCase();
  for (const rawRoot of rootDirs) {
    if (normalizeFsPath(rawRoot).toLowerCase() === low) {
      return null;
    }
  }
  const idx = Math.max(clean.lastIndexOf("\\"), clean.lastIndexOf("/"));
  if (idx <= 0) return null;
  const parent = clean.slice(0, idx);
  // Check if parent still lives inside or equals one of the added root dirs
  const parentLow = parent.toLowerCase();
  const stillInsideRoot = rootDirs.some((r) => {
    const rLow = normalizeFsPath(r).toLowerCase();
    return parentLow === rLow || parentLow.startsWith(rLow + "\\");
  });
  return stillInsideRoot ? parent : null;
}

export function collectDiskDirCrumbs(
  dirPath: string,
  rootDirs: string[]
): { path: string; name: string }[] {
  const clean = normalizeFsPath(dirPath);
  const cleanLow = clean.toLowerCase();
  const matchingRoot = rootDirs
    .map(normalizeFsPath)
    .find((r) => {
      const rLow = r.toLowerCase();
      return cleanLow === rLow || cleanLow.startsWith(rLow + "\\");
    });
  if (!matchingRoot) {
    const name = splitParts(clean).pop() || clean;
    return [{ path: clean, name }];
  }
  const rootParts = splitParts(matchingRoot);
  const rootName = rootParts[rootParts.length - 1] || matchingRoot;
  const crumbs: { path: string; name: string }[] = [{ path: matchingRoot, name: rootName }];
  const rel = clean.slice(matchingRoot.length).replace(/^[\\/]+/, "");
  if (!rel) return crumbs;
  const sep = getSep(matchingRoot);
  let cur = matchingRoot;
  for (const seg of splitParts(rel)) {
    cur = `${cur}${sep}${seg}`;
    crumbs.push({ path: cur, name: seg });
  }
  return crumbs;
}
