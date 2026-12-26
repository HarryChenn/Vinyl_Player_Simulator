import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addRecent, isSaved, readShelf, toggleSaved } from '../src/catalog/shelf';
import type { Album, Pressing } from '../src/catalog/types';

const al = (source: Album['source'], id: string, title = 'Rumours', artist = 'Fleetwood Mac') => ({ source, id, title, artist, year: '', genre: '', pressings: [] }) as Album, pr = (id: string) => ({ id, sides: [] }) as unknown as Pressing;
beforeEach(() => { const m = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }); });
const got = () => readShelf('recent').map(x => `${x.src}/${x.id}/${x.pid}`);

describe('最近播放', () => {
  it('同一张反复放只有一条，排到最前，停在最后放的那一版', () => {
    addRecent(al('discogs', '1'), pr('a')); addRecent(al('discogs', '2', 'Tusk'), pr('t')); addRecent(al('discogs', '1'), pr('a')); expect(got()).toEqual(['discogs/1/a', 'discogs/2/t']);
    addRecent(al('discogs', '1'), pr('b')); expect(got()).toEqual(['discogs/1/b', 'discogs/2/t']);
  });
  it('从精选进和从全部唱片进是同一张；同一来源里的同名专辑是两张', () => {
    addRecent(al('picks', '9'), pr('x')); addRecent(al('discogs', '1', 'rumours'), pr('a')); expect(got()).toEqual(['discogs/1/a']);
    addRecent(al('discogs', '5', 'Weezer', 'Weezer'), pr('blue')); addRecent(al('discogs', '6', 'Weezer', 'Weezer'), pr('green')); expect(got()).toEqual(['discogs/6/green', 'discogs/5/blue', 'discogs/1/a']);
  });
  it('以前存下的重复也合成一条；收藏可以留几个版本', () => {
    const o = (id: string, pid: string) => ({ src: 'discogs', id, pid, title: 'T' + id, artist: 'A', pressing: {}, at: 0 }); localStorage.setItem('vinyl-recent', JSON.stringify([o('1', 'b'), o('2', 'c'), o('1', 'a')])); expect(got()).toEqual(['discogs/1/b', 'discogs/2/c']);
    toggleSaved(al('discogs', '1'), pr('a')); toggleSaved(al('discogs', '1'), pr('b')); expect(readShelf('saved')).toHaveLength(2); expect(isSaved(al('discogs', '1'), pr('a'))).toBe(true);
  });
});
