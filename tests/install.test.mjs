import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';

test('installer preserves the old version on download failure and rolls back activation failures', () => {
    const root = mkdtempSync(join(tmpdir(), 'dhp-install-test-'));
    try {
        const bin = join(root, 'bin');
        mkdirSync(bin);
        const script = join(root, 'install.sh');
        writeFileSync(script, readFileSync(new URL('../install.sh', import.meta.url)));
        const dest = join(root, 'data/gnome-shell/extensions/dock-hover-preview@kaleabcodes.dev');
        mkdirSync(dest, {recursive: true});
        writeFileSync(join(dest, 'old-version'), 'keep me');
        const command = (name, contents) => writeFileSync(join(bin, name), `#!/bin/sh\n${contents}\n`, {mode: 0o755});
        command('curl', 'exit 22');
        command('gsettings', 'if [ "$1" = get ]; then echo "[]"; else exit 1; fi');
        command('gnome-extensions', 'exit 0');
        const env = {...process.env, PATH: `${bin}:${process.env.PATH}`, XDG_DATA_HOME: join(root, 'data')};
        const run = () => {
            const result = spawnSync('bash', [script], {env, encoding: 'utf8', cwd: root});
            assert.ifError(result.error);
            return result;
        };
        assert.notEqual(run().status, 0);
        assert.equal(readFileSync(join(dest, 'old-version'), 'utf8'), 'keep me');

        // Serve a complete local archive through the curl stub; no network used.
        const source = join(root, 'archive/source');
        mkdirSync(join(source, 'schemas'), {recursive: true});
        const installer = readFileSync(script, 'utf8');
        const files = installer.match(/FILES=\(([\s\S]*?)\)/)[1].trim().split(/\s+/);
        for (const name of files)
            writeFileSync(join(source, name), 'test build');
        writeFileSync(join(source, 'metadata.json'), JSON.stringify({uuid: 'dock-hover-preview@kaleabcodes.dev'}));
        writeFileSync(join(source, 'schemas/test.gschema.xml'),
            '<schemalist><schema id="test.dhp" path="/test/dhp/"><key name="value" type="b"><default>true</default></key></schema></schemalist>');
        const archive = join(root, 'build.tar.gz');
        execFileSync('tar', ['-czf', archive, '-C', join(root, 'archive'), 'source']);
        command('curl', `cat '${archive}'`);
        const failedActivation = run();
        assert.notEqual(failedActivation.status, 0);
        assert.match(failedActivation.stderr, /restored the previous version/);
        assert.equal(readFileSync(join(dest, 'old-version'), 'utf8'), 'keep me');

        command('gsettings', 'if [ "$1" = get ]; then echo "[]"; fi');
        const success = run();
        assert.equal(success.status, 0, success.stderr);
        assert.equal(existsSync(join(dest, 'old-version')), false);
        assert.equal(readFileSync(join(dest, 'extension.js'), 'utf8'), 'test build');
        assert.equal(existsSync(join(dest, 'schemas/gschemas.compiled')), true);
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
});
