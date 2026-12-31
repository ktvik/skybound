"""The file format of the maps: deflated u32 header length, JSON header, planes. Read by src/maps/common/pack.ts."""
import json, struct, zlib
import numpy as np


class Writer:
    def __init__(self): self.planes, self.blob = [], []

    def plane(self, id, a, scale=1, **kw):
        """2D second differences, zigzag, low and high bytes apart: deflate does the rest."""
        if a.dtype == np.uint8: data = a.tobytes(); typ = 'u8'
        elif kw.pop('level', False) or np.isnan(a).any():
            u = np.where(np.isnan(a), 0, np.round(np.nan_to_num(a) * scale) + 1).astype(np.int32)   # 0 marks dry land
            z = (np.diff(u, axis=1, prepend=0) & 0xffff).astype(np.uint16); typ = 'level'
            data = (z & 255).astype('u1').tobytes() + (z >> 8).astype('u1').tobytes()
        else:
            q = np.round(a * scale).astype(np.int32)
            d = np.diff(np.diff(q, axis=0, prepend=0), axis=1, prepend=0); z = (((d << 1) ^ (d >> 31)) & 0xffff).astype(np.uint16); typ = 'height'
            data = (z & 255).astype('u1').tobytes() + (z >> 8).astype('u1').tobytes()
        self.planes.append(dict(id=id, type=typ, w=a.shape[1], h=a.shape[0], scale=scale, bytes=len(data), **kw)); self.blob.append(data)

    def write(self, path, head):
        j = json.dumps({**head, 'planes': self.planes}, ensure_ascii=False, separators=(',', ':'), default=lambda a: a.tolist()).encode()
        z = zlib.compress(struct.pack('<I', len(j)) + j + b''.join(self.blob), 9)
        with open(path, 'wb') as f: f.write(z)
        return len(z)


def read(path):
    """Header, and the planes in order as (description, array)."""
    b = zlib.decompress(open(path, 'rb').read()); size = struct.unpack('<I', b[:4])[0]; head = json.loads(b[4:4 + size]); at, out = 4 + size, []
    for p in head['planes']:
        raw = b[at:at + p['bytes']]; at += p['bytes']; shape = p['h'], p['w']
        if p['type'] == 'u8': a = np.frombuffer(raw, 'u1').reshape(shape).copy()
        else:
            half = p['bytes'] // 2; z = np.frombuffer(raw[:half], 'u1').astype(np.int64) | np.frombuffer(raw[half:], 'u1').astype(np.int64) << 8; z = z.reshape(shape)
            if p['type'] == 'height': a = np.cumsum(np.cumsum((z >> 1) ^ -(z & 1), axis=1), axis=0) / p['scale']
            else: u = np.cumsum(z, axis=1) & 0xffff; a = np.where(u == 0, np.nan, (u - 1) / p['scale'])
        out.append((p, a))
    return head, out
