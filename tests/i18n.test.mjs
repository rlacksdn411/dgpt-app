import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadAllDictionaries, deviceLang } from '../src/i18n.ts'

// Every language has every entry, nothing is left empty, and lists keep their length.
test('every language is complete', async () => {
  const dictionaries = await loadAllDictionaries()
  const ko = dictionaries.ko
  for (const [code, dict] of Object.entries(dictionaries)) {
    assert.deepEqual(Object.keys(dict).sort(), Object.keys(ko).sort(), code)
    for (const [key, value] of Object.entries(dict)) {
      const sample =
        typeof value === 'function'
          ? value('X', 'Y', 'Z')
          : Array.isArray(value)
            ? value.flat().join('')
            : value
      if (key === 'replyRule' && code === 'ko') continue
      assert.ok(String(sample).trim(), `${code}.${key} is empty`)
      if (Array.isArray(value)) assert.equal(value.length, ko[key].length, `${code}.${key} length`)
      // Nothing outside Korean should still be Korean text.
      if (code !== 'ko')
        assert.ok(!/[가-힣]/.test(String(sample)), `${code}.${key} still has Korean: ${sample}`)
    }
  }
})
test('values passed in show up in the sentence', async () => {
  const dictionaries = await loadAllDictionaries()
  for (const [code, d] of Object.entries(dictionaries)) {
    assert.match(d.maxFiles(10), /10/, code)
    assert.match(d.oldFormat('a.hwp'), /a\.hwp/, code)
    assert.match(d.usageLine('1', '2', '3'), /1.*2.*3/s, code)
    assert.match(d.titlePrompt('QQ', 'AA'), /QQ[\s\S]*AA/, code)
  }
})
test('the phone language picks the app language, English for others', () => {
  assert.equal(deviceLang(['ko-KR']), 'ko')
  assert.equal(deviceLang(['zh-Hans-CN']), 'zh')
  assert.equal(deviceLang(['ja']), 'ja')
  assert.equal(deviceLang(['vi-VN', 'en-US']), 'vi')
  assert.equal(deviceLang(['fr-FR', 'ja-JP']), 'ja')
  assert.equal(deviceLang(['fr-FR']), 'en')
})
