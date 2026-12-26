import { expect, test } from 'vitest';
import { isBy } from '../src/catalog/all';
import { credits } from '../src/catalog/words';
import type { Album } from '../src/catalog/types';

const by = (artist: string, who: string) => isBy({ artist } as Album, who);

test('署名拆成一个个名字，乐队名里的 & 和逗号不拆', () => {
  const names = (s: string) => credits(s).filter((_, i) => i % 2 === 0);
  expect(names('Neil Young With Crazy Horse')).toEqual(['Neil Young', 'Crazy Horse']);
  expect(names('Ryuichi Sakamoto = 坂本龍一')).toEqual(['Ryuichi Sakamoto = 坂本龍一']);
  expect(names('Alva Noto & Ryuichi Sakamoto')).toEqual(['Alva Noto', 'Ryuichi Sakamoto']);
  expect(names('Yoko Kanno = 菅野よう子, The Seatbelts = シートベルツ')).toEqual(['Yoko Kanno = 菅野よう子', 'The Seatbelts = シートベルツ']);
  expect(names('John Williams, The London Symphony Orchestra')).toEqual(['John Williams', 'The London Symphony Orchestra']);
  expect(names('Stan Getz / Charlie Byrd')).toEqual(['Stan Getz', 'Charlie Byrd']);
  for (const x of ['AC/DC', 'Withered Hand', 'Earth, Wind & Fire', 'Simon & Garfunkel', 'Tyler, The Creator', 'The Jesus And Mary Chain', 'King Gizzard And The Lizard Wizard', 'Benny Goodman And His Orchestra', 'Queen & David Bowie']) expect(names(x)).toEqual([x]);
  for (const x of ['Technotronic Featuring Felly', 'Ryuichi Sakamoto, David Byrne And Cong Su']) expect(credits(x).join('')).toBe(x);
});

test('按艺人列唱片时名字要整个对上', () => {
  for (const [a, w] of [['Prince And The Revolution', 'Prince'], ['Prince And The Revolution', 'The Revolution'], ['The Beatles', 'Beatles'], ['The Miles Davis Quintet', 'Miles Davis'], ['Earth, Wind & Fire With The Emotions', 'Earth, Wind & Fire'], ['Ryuichi Sakamoto = 坂本龍一', '坂本龙一'], ['Yoko Kanno = 菅野よう子, The Seatbelts = シートベルツ', 'The Seatbelts'], ['Can', 'CAN'], ['Nujabes + Shing02', 'Nujabes'], ['Queen & David Bowie', 'Queen'], ['Ryuichi Sakamoto', 'Ryuichi Sakamoto = 坂本龍一'], ['大貫妙子 & 坂本龍一', 'Ryuichi Sakamoto = 坂本龍一'], ['Tyler, The Creator', 'Tyler, The Creator']]) expect([a, w, by(a, w)]).toEqual([a, w, true]);
  for (const [a, w] of [['Prince Buster', 'Prince'], ['Queen Latifah', 'Queen'], ['Canned Heat', 'Can'], ['Love And Rockets', 'Love'], ['G.L. And Band', 'The Band'], ['The Good, The Bad & The Queen', 'Queen'], ['The Band', '']]) expect([a, w, by(a, w)]).toEqual([a, w, false]);
});
