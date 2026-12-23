import { isAllowedOrigin } from './cors-origins';

const ALLOWED = [
  'https://hostalmayelewoo.netlify.app',
  'http://localhost:5000',
];

describe('isAllowedOrigin', () => {
  it('allows the listed origins and requests without an Origin header', () => {
    expect(
      isAllowedOrigin('https://hostalmayelewoo.netlify.app', ALLOWED),
    ).toBe(true);
    expect(isAllowedOrigin('http://localhost:5000', ALLOWED)).toBe(true);
    expect(isAllowedOrigin(undefined, ALLOWED)).toBe(true);
  });

  it.each([
    'https://deploy-preview-29--hostalmayelewoo.netlify.app',
    'https://spec-16--hostalmayelewoo.netlify.app',
    'https://6766a1b2c3--hostalmayelewoo.netlify.app',
  ])('allows the Netlify preview %s', (origin) => {
    expect(isAllowedOrigin(origin, ALLOWED)).toBe(true);
  });

  it.each([
    'https://evil.com',
    'https://hostalmayelewoo.netlify.app.evil.com',
    'https://x--hostalmayelewoo.netlify.app.evil.com',
    'https://evil--otrositio.netlify.app',
    'http://deploy-preview-1--hostalmayelewoo.netlify.app',
    'https://a.b--hostalmayelewoo.netlify.app',
    'https://--hostalmayelewoo.netlify.app',
    'null',
    'https://HOSTALMAYELEWOO.netlify.app',
    'https://x--hostalmayelewoo.netlify.app:8443',
    'https://-x--hostalmayelewoo.netlify.app',
    'https://evil.com#--hostalmayelewoo.netlify.app',
  ])('rejects %s', (origin) => {
    expect(isAllowedOrigin(origin, ALLOWED)).toBe(false);
  });
});
