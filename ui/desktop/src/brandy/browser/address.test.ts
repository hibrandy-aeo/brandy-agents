import { expect, it } from 'vitest';
import { addressOf, plainAgent, problemOf, webAddress } from './address';

it('takes addresses as they are typed, and searches for the rest', () => {
  expect(addressOf('harborcoffee.example')).toBe('https://harborcoffee.example/');
  expect(addressOf(' localhost:3000/a?b=1 ')).toBe('http://localhost:3000/a?b=1');
  expect(addressOf('192.168.1.4')).toBe('http://192.168.1.4/');
  expect(addressOf('http://harborcoffee.example/x')).toBe('http://harborcoffee.example/x');
  expect(addressOf('best roast for filter')).toBe(
    'https://www.google.com/search?q=best%20roast%20for%20filter'
  );
  expect(addressOf('what is node.js')).toContain('/search?q=');
});

it('opens nothing but websites', () => {
  for (const other of [
    'file:///etc/passwd',
    'javascript:alert(1)',
    'chrome://settings',
    'data:,x',
  ]) {
    expect(webAddress(other)).toBeNull();
    expect(addressOf(other)).toContain('https://www.google.com/search?q=');
  }
});

it('says in plain words what went wrong', () => {
  expect([-106, -105, -201, -102].map(problemOf)).toEqual([
    'offline',
    'address',
    'unsafe',
    'other',
  ]);
});

it('does not tell websites which app this is', () => {
  const full =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) BrandyAgents/0.8.0 Chrome/150.0.0.0 Electron/45.4.1 Safari/537.36';
  expect(plainAgent(full)).toBe(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36'
  );
});
