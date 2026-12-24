import { importItem } from './item-import';
import { isQti1, isQti2, toQti3 } from './qti2';
import { qtiRuntime } from './qti-runtime';

const item = (body: string, processing = template('match_correct'), declared = correct) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<assessmentItem xmlns="http://www.imsglobal.org/xsd/imsqti_v2p2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.imsglobal.org/xsd/imsqti_v2p2 imsqti_v2p2.xsd" identifier="i" title="The title" adaptive="false" timeDependent="false">
<responseDeclaration identifier="RESPONSE" cardinality="single" baseType="identifier">${declared}</responseDeclaration>
<outcomeDeclaration identifier="SCORE" cardinality="single" baseType="float"/>
<itemBody>${body}</itemBody>
${processing}</assessmentItem>`;
const correct = '<correctResponse><value>B</value></correctResponse>';
const template = (name: string) =>
  `<responseProcessing template="http://www.imsglobal.org/question/qti_v2p2/rptemplates/${name}"/>`;
const choice = (prompt = 'Which one?') =>
  `<choiceInteraction responseIdentifier="RESPONSE" shuffle="false" maxChoices="1"><prompt>${prompt}</prompt><simpleChoice identifier="A">a</simpleChoice><simpleChoice identifier="B">b</simpleChoice></choiceInteraction>`;
const read = (xml: string) => {
  const found = importItem(toQti3(xml));
  if ('left' in found) throw new Error(found.left);
  return found.imported;
};

describe('a QTI 2 item as QTI 3', () => {
  it('is the same item under its new names, valid for the engine', () => {
    const xml = toQti3(item(choice()));
    expect(qtiRuntime.validate(xml)).toMatchObject({ ok: true });
    expect(xml).toContain(
      '<qti-choice-interaction response-identifier="RESPONSE" shuffle="false" max-choices="1">',
    );
    expect(xml).toContain('xmlns="http://www.imsglobal.org/xsd/imsqtiasi_v3p0"');
    expect(xml).toContain(
      '<qti-response-processing template="https://purl.imsglobal.org/spec/qti/v3p0/rptemplates/match_correct.xml"/>',
    );
    expect(xml).not.toContain('schemaLocation');
    expect(read(item(choice()))).toMatchObject({
      question: { type: 'single_choice', prompt: 'Which one?' },
      changes: [],
    });
  });

  it('keeps its texts, its HTML and what is no element of QTI’s as they are', () => {
    const kept =
      '<p class="Intro">maxChoices &lt;simpleChoice&gt; <em>x</em><br/></p><!-- <simpleChoice baseType="a"/> --><p><![CDATA[<prompt maxChoices="1">]]></p>';
    expect(toQti3(item(kept + choice()))).toContain(kept);
    const math =
      '<math xmlns="http://www.w3.org/1998/Math/MathML"><mfenced><mi mathVariant="b">x</mi></mfenced></math><m:math><m:mi>y</m:mi></m:math>';
    const xml = toQti3(item(`<p>${math}</p>${choice()}`));
    expect(xml).toContain(math);
    // What follows is QTI's again.
    expect(xml).toContain('<qti-choice-interaction');
  });

  it('grades by rules of its own, renamed with the rest', () => {
    const rules =
      '<responseProcessing><responseCondition><responseIf><match><variable identifier="RESPONSE"/><baseValue baseType="identifier">A</baseValue></match><setOutcomeValue identifier="SCORE"><baseValue baseType="float">2</baseValue></setOutcomeValue></responseIf></responseCondition></responseProcessing>';
    const { question, changes } = read(item(choice(), rules, ''));
    expect(question.options.map((o) => o.isCorrect)).toEqual([true, false]);
    expect(changes).toEqual([]);
  });

  it('a block for who takes the test is a text, one for who marks it is left out', () => {
    const blocks =
      '<rubricBlock view="candidate"><p>Take your time.</p></rubricBlock><rubricBlock view="scorer tutor"><p>B is right.</p><rubricBlock view="candidate"><p>In it</p></rubricBlock></rubricBlock>';
    expect(read(item(blocks + choice())).question.prompt).toBe('Take your time.\n\nWhich one?');
  });

  it('leaves alone a QTI 3 item, and tells QTI 1.2 from both', () => {
    const three = toQti3(item(choice()));
    expect(toQti3(three)).toBe(three);
    expect([isQti2(item(choice())), isQti2(three)]).toEqual([true, false]);
    expect(isQti1('<questestinterop><item/></questestinterop>')).toBe(true);
    expect(isQti1(item(choice()))).toBe(false);
  });
});
