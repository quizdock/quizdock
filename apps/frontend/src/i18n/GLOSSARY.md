# Translation guide

The word each language uses for QuizDock's own concepts (lobby, host, session,
console, projection…) is in the [Weblate glossary](https://hosted.weblate.org/projects/quizdock/glossary/):
Weblate highlights it while you translate, and the translators of each language
keep their column. This page holds what a glossary cannot: the rules shared by
every language, then the style of each one. It extends the vocabulary ratified in
[ADR 0001](../../../../docs/adr/0001-i18n-et-glossaire.md).

## Every language

- **lobby, quiz, session**: three levels.
  - **lobby** (fr _salon_): what participants join with the PIN and stay in, the
    wait between quizzes included. One word per language, never two; `room` stays in
    code identifiers and routes. Being physically there is _on site_ (fr _dans la
    salle_), never the lobby's word.
  - **quiz**: the one being played in it (_Start the quiz_, _Quiz paused_).
  - **session**: afterwards only, one quiz played as History keeps it.
- **participant**: the person answering, who may be a student or a colleague;
  **host**: the person presenting (fr _animateur_).
- **audio, effect, sound**: _audio_ is a recorded medium beside image and video;
  _effect_ the game's short sounds (tick, gong, countdown); the device's output
  follows the language's idiom (fr _le son_, de _Ton_, es _sonido_).
- **leave, stop, close**: a participant _leaves_ the lobby; the host _stops_ a quiz
  (never _end_, which reads like the normal end at the podium) and _closes_ the
  lobby.
- **answer choice** is what the author writes for a participant to pick; _answers_
  are what participants send.
- **explanation**: the note shown with the right answer, not a _solution_ (a poll
  has none) nor _feedback_; **reviews**: participants rating a quiz.
- **looking back / back to live**: the host showing a played step again; nothing is
  replayed.
- **store** (fr _store_): the quizzes hosts offer on the instance, and the
  **community store**, the ones offered from repositories, which an instance may
  read. The software sense, as in App Store or KDE Store: a place to find and take
  things, free here. Never a shop's word (fr _boutique_, _magasin_): nothing is sold.
- **ready, publish**: a draft is _marked as ready_ (fr _Marquer comme prêt_), which lets it
  be presented. _Publish_ (fr _Publier_) is only for the places a quiz can be found: the
  other hosts here, solo mode, the store. Never one for the other.
- **category**: what a quiz is about, the store's first filter (`store:category.*`). Never the word
  your language uses for **theme**, which is a quiz's look, if the two would be confused.
- **scoring** is how an answer earns points; **points** (standard, double, fixed)
  the amount.
- **Short labels**: a key ending in `Short` is the button's or the chip's text where room is
  scarce. One word where the language allows it, and never what the icon beside it says
  already: next to a +, `timeline.addShort` is _Element_ (fr _Élément_), not _Add_. The full
  sentence is its neighbour (`timeline.add`), said in the tooltip and to screen readers. A
  longer one is cut with an ellipsis on a phone.
- **Variables and tags**: keep `{{variables}}` and `<tags>` exactly as written, and
  move them wherever the grammar needs them. Fill every plural form Weblate shows.
- **No operator's word on screen**: a host or a participant does not know what an
  _instance_ is. Say _Local_, _here_, _the default_, or nothing. In the administration,
  say _QuizDock_ for what runs, _this server_ for the machine; the word stays in the
  settings' reference (`schema/settings.json`) and in the operator documentation.
- **No code shows**: error codes (`quiz.not_found`…) are translated in `errors`.

## Each language

- **Czech (`cs`)**: formal _vy_ (_Zadejte PIN_); labels and buttons in the infinitive
  (_Uložit_); quotes „…“, ordinals `{{count}}.`, points _b._, decimal comma; four
  plural forms, `_many` the decimal one.
- **German (`de`)**: neutral infinitive style (_Quiz starten_), _Sie_ where an address
  is unavoidable, never _du_; gender-neutral roles (_Quizleitung_, _Teilnehmende_);
  _Stoppen_ for a quiz so that _Abbrechen_ stays Cancel; ordinals `{{count}}.`,
  quotes „…“. Machine-assisted: native review welcome.
- **French (`fr`)**: _vous_ for everyone, the participant included, never _tu_: a
  quiz is also played at work or among strangers. Where a wording without a pronoun is
  as short, it wins (_Classement : 3ᵉ_); infinitive for buttons (_Enregistrer_); quotes
  « … », ordinals `{{count}}ᵉ`.
- **Hindi (`hi`)**: everyday UI Hindi in Devanagari, respectful आप; software
  loanwords people use (क्विज़, रूम, स्लाइड) over coinages; sentences end with ।;
  numeric ordinals (1ला, 2रा, 6ठा). Machine-assisted: native review welcome.
- **Italian (`it`)**: informal _tu_, impersonal forms or infinitives for labels;
  quotes «…»; _Disconnettiti_ for log out so that _Esci_ stays leaving the lobby.
  Machine-assisted: native review welcome.
- **Japanese (`ja`)**: polite です/ます sentences, short noun phrases for labels;
  full-width punctuation (、。：「」（）), no space around `{{variables}}` except next
  to Latin terms; counters carry the plural (`{{count}}問`, `{{count}}人`); true /
  false is ○×. Machine-assisted: native review welcome.
- **Polish (`pl`)**: imperative or infinitive for buttons (_Zapisz_), informal _ty_;
  quotes „…”, ordinals `{{count}}.`; four plural forms (1 pytanie, 2 pytania,
  5 pytań, 1,5 pytania). Machine-assisted: native review welcome.
- **Portuguese (`pt-PT`, `pt-BR`)**: one language written twice (ecrã / tela,
  telemóvel / celular, ficheiro / arquivo); pt-PT addresses the user with _tu_,
  pt-BR with _você_ or no pronoun; infinitives for buttons; quotes “…”, ordinals
  `{{count}}.º`. pt-PT welcomes a reader from Portugal.
- **Russian (`ru`)**: four plural forms, always with `{{count}}`; ordinals
  `{{count}}-е`; _квиз_ rather than _викторина_; «…» quotes, polite lowercase _вы_.
  Machine-assisted: native review welcome.
- **Swedish (`sv`)**: informal _du_; imperative for buttons (_Spara_, _Avbryt_);
  quotes ”…”, the same mark on both sides, ordinals `{{count}}:a` / `{{count}}:e`,
  decimal comma; two plural forms. Translated by Daniel Nylander.
- **Traditional Chinese (`zh-TW`)**: Taiwan usage (資料, 檔案, 儲存, 簡報 for a slide,
  畫面 for an app screen, 螢幕 for the physical one); 「」 quotes. Contributed and
  reviewed by [@noeFly](https://github.com/noeFly) (#1, #16).
- **Turkish (`tr`)**: natural sentence order around `{{variables}}`; PIN and product
  names kept.
