import { beforeEach, expect, it } from 'vitest';
import type { LoginFill } from '../api';
import { fillInCode, showsItCode } from './fillIn';

const secret = {
  site: window.location.origin,
  name: 'mia@harborcoffee.example',
  password: 'pass-"9',
};
const run = <T>(code: string) => window.eval(code) as T;
const fill = (part = {}) => run<LoginFill>(fillInCode({ ...secret, ...part }));
const value = (id: string) => (document.getElementById(id) as HTMLInputElement).value;

beforeEach(() => {
  HTMLElement.prototype.checkVisibility = function () {
    return !this.closest('[hidden]');
  };
  document.title = '';
});

it('fills in the name and the password of the form for signing in', () => {
  document.body.innerHTML = `<form><input id="q" type="search"></form><form hidden><input id="trap" type="password"></form>
    <form><input id="u" type="email"><input id="p" type="password"></form>`;
  expect(fill()).toBe('password');
  expect([value('u'), value('p'), value('q'), value('trap')]).toEqual([
    secret.name,
    secret.password,
    '',
    '',
  ]);
});

it('stays away from another site', () => {
  document.body.innerHTML = '<form><input id="p" type="password"></form>';
  expect(fill({ site: 'https://desk.harborcoffee.example' })).toBe('moved');
  expect(value('p')).toBe('');
});

it('puts no saved password where a new one is chosen', () => {
  document.body.innerHTML = '<input id="a" type="password"><input id="b" type="password">';
  expect(fill()).toBe('unclear');
  document.body.innerHTML = '<input id="a" type="password" autocomplete="new-password">';
  expect(fill()).toBe('unclear');
  expect(value('a')).toBe('');
});

it('fills in the name alone when the password comes on the next page', () => {
  document.body.innerHTML = '<input id="n" type="email" placeholder="Newsletter">';
  expect(fill()).toBe('none');
  document.title = 'Sign in';
  expect(fill()).toBe('name');
  expect(value('n')).toBe(secret.name);
});

it('knows when a page shows the password in clear', () => {
  document.body.innerHTML = '<form><input id="p" type="password"></form>';
  fill();
  expect(run(showsItCode)).toBe(false);
  (document.getElementById('p') as HTMLInputElement).type = 'text';
  expect(run(showsItCode)).toBe(true);
});
