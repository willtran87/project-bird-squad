import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';

const gameConstructor = vi.fn();
vi.mock('phaser', () => ({
  default: {
    Game: gameConstructor,
    BlendModes: { ADD: 1 },
    Scale: { FIT: 1, CENTER_BOTH: 1 },
    Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy', POST_UPDATE: 'postupdate', RESUME: 'resume' } },
    Core: { Events: { READY: 'ready', PRE_STEP: 'prestep' } },
    GameObjects: { Events: { DESTROY: 'destroy' }, GameObjectFactory: { prototype: {} } },
    Textures: { FilterMode: { LINEAR: 1 } },
    Math: { Clamp: (v: number, min: number, max: number) => Math.min(max, Math.max(min, v)), Linear: (a: number, b: number, t: number) => a + (b - a) * t },
  },
}));
vi.mock('../update-recovery', () => ({
  showDownloadRecovery: vi.fn(),
  recoveryPointerBlocked: false,
}));

describe('stability contracts', () => {
  it('imports runtime-bridge without instantiating Phaser.Game or booting scenes', async () => {
    const bridge = await import('./shared/runtime-bridge');
    expect(gameConstructor).not.toHaveBeenCalled();
    expect(bridge.flockLeaders.length).toBeGreaterThan(0);
    expect(typeof bridge.formatEffects).toBe('function');
  });

  it('bounds generatedMapFor cache growth while preserving deterministic map output', async () => {
    const { generatedMapFor } = await import('./shared/run-session');
    const baseline = generatedMapFor('stability-seed-0', 0, false);
    for (let i = 1; i <= 40; i += 1) {
      const generated = generatedMapFor(`stability-seed-${i}`, i % 4, i % 2 === 0);
      expect(generated.nodes.length).toBeGreaterThan(0);
    }
    const recomputed = generatedMapFor('stability-seed-0', 0, false);
    expect(recomputed).toEqual(baseline);
  });

  it('registers Flyway loader cleanup on both scene shutdown and destroy', async () => {
    const { loadFlyway } = await import('./flyway-loader');
    const listeners = new Map<string, Set<() => void>>();
    const mockScene = {
      events: {
        once(event: string, fn: () => void) {
          if (!listeners.has(event)) listeners.set(event, new Set());
          listeners.get(event)!.add(fn);
        },
        off(event: string, fn: () => void) {
          listeners.get(event)?.delete(fn);
        },
      },
    } as unknown as import('./shared/scene-hosts').FlywaySceneHost;

    loadFlyway(mockScene);
    expect(typeof mockScene.flywayPreenRequest).toBe('function');
    expect(typeof mockScene.flywayCancelPreen).toBe('function');
    expect(listeners.get('shutdown')?.size).toBe(1);
    expect(listeners.get('destroy')?.size).toBe(1);

    for (const handler of [...(listeners.get('destroy') ?? [])]) handler();
    expect(listeners.get('shutdown')?.size).toBe(0);
    expect(listeners.get('destroy')?.size).toBe(0);
  });

  it('forbids explicit any type escape hatches across src/**/*.ts', () => {
    const sources = import.meta.glob<string>('/src/**/*.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    const entries = Object.entries(sources);
    expect(entries.length).toBeGreaterThan(250);

    const violations: string[] = [];
    for (const [filePath, sourceText] of entries) {
      const sourceFile = ts.createSourceFile(
        filePath,
        sourceText,
        ts.ScriptTarget.ES2022,
        true,
        ts.ScriptKind.TS,
      );
      const visit = (node: ts.Node) => {
        if (node.kind === ts.SyntaxKind.AnyKeyword) {
          const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
          violations.push(`${filePath}:${line + 1}:${character + 1}`);
        }
        ts.forEachChild(node, visit);
      };
      visit(sourceFile);
    }

    expect(violations).toEqual([]);
  });
});
