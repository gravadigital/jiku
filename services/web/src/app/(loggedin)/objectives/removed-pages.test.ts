import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const OBJECTIVES_DIR = path.resolve(__dirname);

describe('removed task pages', () => {
  it.each(['by-project', 'by-responsible'])(
    '[134-AC-02] [TAR-23] /objectives/%s no longer has a page, so it answers «No encontramos esta página»',
    (folder) => {
      expect(fs.existsSync(path.join(OBJECTIVES_DIR, folder))).toBe(false);
    }
  );
});
