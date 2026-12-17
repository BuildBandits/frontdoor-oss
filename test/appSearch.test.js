import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

import { appMatchesSearch, htmlToText } from '../src/utils/appSearch.js';

before(() => {
  globalThis.DOMParser = new JSDOM('').window.DOMParser;
});

const app = {
  name: 'Payroll',
  description: 'Salary slips',
  tags: ['HR'],
  long_description: '<p>Open the <a href="https://example.com/help">portal</a> for <strong>caf&egrave;</strong> receipts</p>',
};
const matches = (query) => appMatchesSearch(app, query, htmlToText(app.long_description));

describe('appMatchesSearch', () => {
  it('finds an app by text that is only in the extended description', () => {
    assert.equal(matches('portal'), true);
    assert.equal(matches('RECEIPTS'), true);
    assert.equal(matches('cafè'), true);
  });

  it('does not match HTML tag or attribute names', () => {
    for (const query of ['strong', 'href', 'example.com', '<p>']) {
      assert.equal(matches(query), false, query);
    }
  });

  it('still matches name, description and tags, and an empty query matches all', () => {
    assert.equal(matches('payroll'), true);
    assert.equal(matches('slips'), true);
    assert.equal(matches('hr'), true);
    assert.equal(matches('  '), true);
    assert.equal(appMatchesSearch({ name: 'Mail' }, 'portal'), false);
  });
});
