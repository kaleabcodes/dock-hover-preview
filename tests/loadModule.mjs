import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Exercise extension code in Node with GI boundary objects supplied by tests.
export function loadModule(file, globals, names) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
        .replace(/^import[\s\S]*?;\n/gm, '')
        .replace(/^export (?=class |const |function )/gm, '');
    return vm.runInNewContext(`${source}\n;({${names.join(',')}});`, globals);
}
