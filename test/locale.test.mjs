import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const clientSource = await readFile(new URL('../client.js', import.meta.url), 'utf8');
const LOCALES = ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'];

function readDictionary(locale) {
  const marker = `    const ${locale} = {`;
  const start = clientSource.indexOf(marker);
  assert.notEqual(start, -1, `dictionary ${locale} must exist`);
  const end = clientSource.indexOf('\n    };', start);
  assert.notEqual(end, -1, `dictionary ${locale} must end`);
  const entries = new Map();
  for (const line of clientSource.slice(start, end).split(/\r?\n/)) {
    const match = /^ {6}([A-Za-z]+): '(.+)',$/.exec(line);
    if (match !== null) entries.set(match[1], match[2]);
  }
  return entries;
}

const dictionaries = new Map(LOCALES.map(locale => [locale, readDictionary(locale)]));

function placeholders(value) {
  return [...value.matchAll(/\{([A-Za-z]+)\}/g)].map(match => match[1]).sort();
}

test('all client dictionaries contain the same keys and placeholders', () => {
  const reference = dictionaries.get('zh');
  assert.ok(reference.size > 30, 'the reference dictionary should be populated');
  for (const locale of LOCALES) {
    const dictionary = dictionaries.get(locale);
    assert.deepEqual([...dictionary.keys()], [...reference.keys()], `${locale} key order and set`);
    for (const [key, value] of reference) {
      assert.deepEqual(
        placeholders(dictionary.get(key)),
        placeholders(value),
        `${locale}.${key} placeholders`,
      );
      assert.notEqual(dictionary.get(key).trim(), '', `${locale}.${key} must not be empty`);
    }
  }
});

test('all t() keys used by the client are defined', () => {
  const keys = new Set(dictionaries.get('zh').keys());
  for (const name of ['statusQueued', 'statusDownloading', 'statusCompleted', 'statusFailed', 'statusCanceled']) {
    assert.ok(keys.has(name), `${name} is used through STATUS_KEYS`);
  }
  for (const match of clientSource.matchAll(/\bt\('([^']+)'/g)) {
    assert.ok(keys.has(match[1]), `missing client copy key: ${match[1]}`);
  }
});

test('every built-in DSH locale has complete plugin display metadata', async () => {
  const files = (await readdir(new URL('../locale/', import.meta.url))).filter(name => name.endsWith('.json')).sort();
  const expected = LOCALES.map(locale => `${locale}.json`).sort();
  assert.deepEqual(files, expected);
  for (const file of files) {
    const metadata = JSON.parse(await readFile(new URL(`../locale/${file}`, import.meta.url), 'utf8'));
    assert.equal(typeof metadata.meta?.title, 'string', `${file} title`);
    assert.ok(metadata.meta.title.trim() !== '', `${file} title must not be empty`);
    assert.equal(typeof metadata.meta?.description, 'string', `${file} description`);
    assert.ok(metadata.meta.description.includes('download_seek'), `${file} description should name the tool`);
    assert.ok(metadata.meta.description.length > 80, `${file} description should explain the capability and limits`);
  }
});
