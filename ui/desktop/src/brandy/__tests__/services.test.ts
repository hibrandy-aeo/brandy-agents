import { describe, expect, it, vi } from 'vitest';
import { englishFor } from '../locale';
import { keyRefusal } from '../serviceKeys';

const answers = (status: number, text = '') =>
  vi.fn().mockResolvedValue({ status, text: async () => text });

describe('keys of services with a public model list', () => {
  it('asks the service whose key it is', async () => {
    const refuses = answers(401, 'User not found');
    expect(await keyRefusal('openrouter', 'k', refuses)).toBe('401: User not found');
    expect(refuses).toHaveBeenCalledWith('https://openrouter.ai/api/v1/key', {
      headers: { Authorization: 'Bearer k' },
    });
    expect(await keyRefusal('openrouter', 'k', answers(200))).toBeNull();
    expect(await keyRefusal('openrouter', 'k', answers(500))).toBeNull();
  });

  it('sends a key of any other service nowhere', async () => {
    const nobody = answers(401);
    expect(await keyRefusal('openai', 'k', nobody)).toBeNull();
    expect(nobody).not.toHaveBeenCalled();
  });
});

describe('language', () => {
  it('speaks English with the dates of the place', () => {
    expect(englishFor('de_DE')).toBe('en-DE');
    expect(englishFor('ur')).toBe('en-PK');
    expect(englishFor('??')).toBe('en');
  });
});
