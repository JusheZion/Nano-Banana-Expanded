import { describe, expect, expectTypeOf, it } from 'vitest';
import { publicAssetUrl } from '../viteAssets';

describe('publicAssetUrl', () => {
  it('rejects misspelled environment keys at compile time', () => {
    expectTypeOf<'VITE_SUPABSE_URL'>().not.toExtend<keyof ImportMetaEnv>();
    expectTypeOf<ImportMetaEnv['VITE_SUPABASE_URL']>().toEqualTypeOf<string | undefined>();
  });

  it('keeps public assets under Vite BASE_URL for subpath deployments', () => {
    expect(publicAssetUrl('/assets/images/card.png', '/arcs/')).toBe('/arcs/assets/images/card.png');
  });

  it('normalises missing and duplicate slashes', () => {
    expect(publicAssetUrl('assets/images/card.png', '/')).toBe('/assets/images/card.png');
    expect(publicAssetUrl('/assets/images/card.png', '/arcs')).toBe('/arcs/assets/images/card.png');
  });
});
