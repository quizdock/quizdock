import { BadRequestException } from '@nestjs/common';
import { strToU8, zipSync } from 'fflate';
import type { ArchiveLimits } from './bundle-archive';
import { qtiPackage } from './qti-package';

const LIMITS: ArchiveLimits = { maxEntries: 50, maxEntryBytes: 1e6, maxTotalBytes: 1e6 };
const NS = 'http://www.imsglobal.org/xsd/imsqtiasi_v3p0';
const item = (title: string, body = '<p>Look</p>') =>
  `<qti-assessment-item xmlns="${NS}" identifier="i" title="${title}" adaptive="false" time-dependent="false"><qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="identifier"><qti-correct-response><qti-value>A</qti-value></qti-correct-response></qti-response-declaration><qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float"/><qti-item-body>${body}<qti-choice-interaction response-identifier="RESPONSE" max-choices="1"><qti-prompt>${title}?</qti-prompt><qti-simple-choice identifier="A">a</qti-simple-choice><qti-simple-choice identifier="B">b</qti-simple-choice></qti-choice-interaction></qti-item-body><qti-response-processing template="https://purl.imsglobal.org/spec/qti/v3p0/rptemplates/match_correct.xml"/></qti-assessment-item>`;
const essay = (title: string) =>
  item(title).replace(
    /<qti-choice-interaction[\s\S]*<\/qti-choice-interaction>/,
    '<qti-extended-text-interaction response-identifier="RESPONSE"/>',
  );
const resource = (href: string, type = 'imsqti_item_xmlv3p0') =>
  `<resource identifier="r" type="${type}" href="${href}"><file href="${href}"/></resource>`;
const manifest = (resources: string, title = '') =>
  `<manifest xmlns="http://www.imsglobal.org/xsd/qti/qtiv3p0/imscp_v1p1" xmlns:lom="http://ltsc.ieee.org/xsd/LOM" identifier="m"><metadata><schema>QTI Package</schema>${
    title
      ? `<lom:lom><lom:general><lom:title><lom:string>${title}</lom:string></lom:title></lom:general></lom:lom>`
      : ''
  }</metadata><organizations/><resources>${resources}</resources></manifest>`;
const zip = (files: Record<string, string | Uint8Array>) =>
  Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v]),
      ),
    ),
  );
const open = async (files: Record<string, string | Uint8Array>, name = 'geo.zip') =>
  (await qtiPackage(zip(files), name, LIMITS))!;
const PNG = new Uint8Array([137, 80, 78, 71]);

describe('a QTI package as a quiz', () => {
  it('its items in the order of its test, then the others; its title the test’s', async () => {
    const quiz = await open({
      'imsmanifest.xml': manifest(
        resource('items/a.xml') +
          resource('items/b.xml') +
          resource('items/c.xml') +
          resource('test.xml', 'imsqti_test_xmlv3p0'),
        'Package',
      ),
      'items/a.xml': item('A'),
      'items/b.xml': item('B'),
      'items/c.xml': item('C'),
      'test.xml': `<qti-assessment-test xmlns="${NS}" identifier="t" title="Geography"><qti-test-part><qti-assessment-section><qti-assessment-item-ref identifier="1" href="items/c.xml"/><qti-assessment-item-ref identifier="2" href="items/a.xml"/></qti-assessment-section></qti-test-part></qti-assessment-test>`,
    });
    const { quiz: head, items } = quiz.bundle();
    expect(head.title).toBe('Geography');
    expect(items.map((q) => q.kind === 'question' && q.prompt)).toEqual([
      'Look\n\nC?',
      'Look\n\nA?',
      'Look\n\nB?',
    ]);
    expect(quiz.report()).toEqual({
      source: 'qti',
      converted: 3,
      incomplete: [],
      simplified: [],
      left: [],
    });
  });

  it('is named by its metadata, else by its file; an item alone is a quiz of one', async () => {
    const one = { 'a.xml': item('A') };
    const named = await open({ ...one, 'imsmanifest.xml': manifest(resource('a.xml'), 'Maps') });
    expect(named.bundle().quiz.title).toBe('Maps');
    const unnamed = await open({ ...one, 'imsmanifest.xml': manifest(resource('a.xml')) });
    expect(unnamed.bundle().quiz.title).toBe('geo');
    // The folder itself zipped, as many tools do.
    const folder = await open({
      'geo/a.xml': item('A'),
      'geo/imsmanifest.xml': manifest(resource('a.xml')),
    });
    expect(folder.report().converted).toBe(1);
    const alone = (await qtiPackage(Buffer.from(item('A')), 'capital.xml', LIMITS))!;
    expect(alone.bundle()).toMatchObject({ quiz: { title: 'capital' }, items: [{}] });
  });

  it('brings the pictures it finds, once each, and leaves out a question missing one', async () => {
    const picture = (src: string) => `<p><img src="${src}" alt="A map"/></p>`;
    const quiz = await open({
      'imsmanifest.xml': manifest(
        ['a', 'b', 'gone', 'far', 'out'].map((n) => resource(`items/${n}.xml`)).join(''),
      ),
      'items/a.xml': item('A', picture('../img/the%20map.png')),
      'items/b.xml': item('B', picture('../img/the%20map.png')),
      'items/gone.xml': item('Gone', picture('none.png')),
      'items/far.xml': item('Far', picture('https://example.org/map.png')),
      'items/out.xml': item('Out', picture('../../etc/map.png')),
      'img/the map.png': PNG,
    });
    expect(Object.keys(quiz.files)).toEqual(['media/qti-1.png']);
    expect(quiz.bundle().items).toMatchObject([
      { media: 'media/qti-1.png' },
      { media: 'media/qti-1.png' },
    ]);
    expect(quiz.report().left).toEqual(
      ['Gone', 'Far', 'Out'].map((title) => ({ title, reason: 'media_missing' })),
    );
    // Refused by the application (not a picture after all): its questions go with it.
    quiz.withoutMedia(new Set(['media/qti-1.png']));
    expect(quiz.report()).toMatchObject({ converted: 0, left: { length: 5 } });
  });

  it('says each item left out; with none left, refuses the file with the list', async () => {
    const some = await open({
      'imsmanifest.xml': manifest(resource('a.xml') + resource('b.xml')),
      'a.xml': essay('Why?'),
      'b.xml': item('B'),
    });
    expect(some.report()).toMatchObject({
      converted: 1,
      left: [{ title: 'Why?', reason: 'interaction', interaction: 'extendedText' }],
    });
    const none = await open({
      'imsmanifest.xml': manifest(resource('a.xml')),
      'a.xml': essay('Why?'),
    });
    let refused: unknown;
    try {
      none.bundle();
    } catch (err) {
      refused = (err as BadRequestException).getResponse();
    }
    expect(refused).toEqual({
      code: 'import.qti_empty',
      params: { count: 1 },
      left: [{ title: 'Why?', reason: 'interaction', interaction: 'extendedText' }],
    });
  });

  it.each([
    ['2.1', 'imsqti_item_xmlv2p1', 'imsqti_assessment_xmlv2p1'],
    ['2.2', 'imsqti_item_xmlv2p2', 'imsqti_test_xmlv2p2'],
  ])('a QTI %s package is read as one of QTI 3', async (_, itemType, testType) => {
    const old = (title: string) =>
      `<assessmentItem xmlns="http://www.imsglobal.org/xsd/imsqti_v2p1" identifier="i" title="${title}" adaptive="false" timeDependent="false"><responseDeclaration identifier="RESPONSE" cardinality="single" baseType="identifier"><correctResponse><value>A</value></correctResponse></responseDeclaration><outcomeDeclaration identifier="SCORE" cardinality="single" baseType="float"/><itemBody><choiceInteraction responseIdentifier="RESPONSE" shuffle="false" maxChoices="1"><prompt>${title}?</prompt><simpleChoice identifier="A">a</simpleChoice><simpleChoice identifier="B">b</simpleChoice></choiceInteraction></itemBody><responseProcessing template="http://www.imsglobal.org/question/qti_v2p1/rptemplates/match_correct"/></assessmentItem>`;
    const quiz = await open({
      'imsmanifest.xml': manifest(
        resource('a.xml', itemType) + resource('b.xml', itemType) + resource('t.xml', testType),
      ),
      'a.xml': old('A'),
      'b.xml': old('B'),
      't.xml':
        '<assessmentTest xmlns="http://www.imsglobal.org/xsd/imsqti_v2p1" identifier="t" title="Old test"><testPart><assessmentSection><assessmentItemRef identifier="1" href="b.xml"/></assessmentSection></testPart></assessmentTest>',
    });
    expect(quiz.report()).toMatchObject({ converted: 2, simplified: [], left: [] });
    expect(quiz.bundle()).toMatchObject({
      quiz: { title: 'Old test' },
      items: [{ prompt: 'B?' }, { prompt: 'A?' }],
    });
    const alone = await qtiPackage(Buffer.from(old('A')), 'a.xml', LIMITS);
    expect(alone!.report().converted).toBe(1);
  });

  it('says that QTI 1.2 is not read, rather than that nothing was found', async () => {
    const old = '<questestinterop><assessment ident="a" title="t"/></questestinterop>';
    await expect(
      open({ 'imsmanifest.xml': manifest(resource('a.xml', 'imsqti_xmlv1p2')), 'a.xml': old }),
    ).rejects.toThrow('import.qti_version');
    await expect(qtiPackage(Buffer.from(old), 'a.xml', LIMITS)).rejects.toThrow(
      'import.qti_version',
    );
  });

  it('leaves the other files to their own import, and refuses a package without items', async () => {
    expect(await qtiPackage(zip({ 'quiz.json': '{}' }), 'q.zip', LIMITS)).toBeNull();
    expect(await qtiPackage(Buffer.from('{"format":"x"}'), 'quiz.json', LIMITS)).toBeNull();
    expect(await qtiPackage(Buffer.from('<svg/>'), 'a.svg', LIMITS)).toBeNull();
    await expect(open({ 'imsmanifest.xml': manifest('') })).rejects.toThrow('import.qti_manifest');
    await expect(
      open({ 'imsmanifest.xml': `<!DOCTYPE m [<!ENTITY a "b">]>${manifest(resource('a.xml'))}` }),
    ).rejects.toThrow('import.qti_manifest');
  });
});
