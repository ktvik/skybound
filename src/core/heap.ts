/** Minimal binary min-heap of integer ids, used by flood fill and path finding. */
export class MinHeap {
  private readonly ids: number[] = [];
  private readonly keys: number[] = [];
  get size(): number { return this.ids.length; }

  push(id: number, key: number): void {
    const { ids, keys } = this;
    let i = ids.length;
    ids.push(id); keys.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p]! <= key) break;
      ids[i] = ids[p]!; keys[i] = keys[p]!;
      i = p;
    }
    ids[i] = id; keys[i] = key;
  }

  pop(): number {
    const { ids, keys } = this;
    const top = ids[0]!;
    const id = ids.pop()!, key = keys.pop()!;
    const n = ids.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1]! < keys[c]!) c++;
        if (keys[c]! >= key) break;
        ids[i] = ids[c]!; keys[i] = keys[c]!;
        i = c;
      }
      ids[i] = id; keys[i] = key;
    }
    return top;
  }
}
