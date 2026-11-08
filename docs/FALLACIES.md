# Fallacies Bluff can flag

This file is the single source for how Bluff defines each fallacy. `proxy/fallacies.js` reads it when the proxy starts and builds the analyser prompt from the **Definition**, **Conditions** and **Not this fallacy** lines, so the prompt and this document cannot drift apart. Sources and notes are for people and are not sent to the model. If you change the format of a section, run `npm test` in `proxy/`: a test checks that all 12 sections parse.

Stance: a flag needs every condition to hold. Where the sources disagree, the stricter reading is used. The literature is clear that most of these argument forms are often reasonable, and that the fallacy is the misuse, not the form.

Sources used throughout:

- [SEP] Hans V. Hansen, "Fallacies", *Stanford Encyclopedia of Philosophy*, first published 29 May 2015, substantive revision 30 August 2024. https://plato.stanford.edu/entries/fallacies/
- [IEP] Bradley Dowden, "Fallacies", *Internet Encyclopedia of Philosophy*, ISSN 2161-0002. https://iep.utm.edu/fallacy/
- [Walton 1995] Douglas Walton, *A Pragmatic Theory of Fallacies*, Tuscaloosa: University of Alabama Press, 1995. Summarised in [SEP] section 3.6.
- [Walton 1998] Douglas Walton, *Ad Hominem Arguments*, Tuscaloosa: University of Alabama Press, 1998.
- [Govier 1982] Trudy Govier, "What's wrong with slippery slope fallacies?", *Canadian Journal of Philosophy* 12 (1982): 303–16.
- [Hamblin 1970] C. L. Hamblin, *Fallacies*, London: Methuen, 1970.
- [Conces and Walters 2023] Rory J. Conces and Matthias Walters, "Something Called the 'False Dilemma Fallacy' (FDF): A Return to Formalization Just This Time", *Informal Logic* 43, no. 2 (2023): 280–289. https://doi.org/10.22329/il.v43i2.7171
- [Flew 1975] Antony Flew, *Thinking About Thinking (or, Do I Sincerely Want to be Right?)*, London: Fontana/Collins, 1975.

## ad hominem

**Definition:** Rejecting someone's claim or argument because of a fact about the person making it, when that fact has no bearing on whether the claim is true.

**Conditions:**
1. The speaker attacks the person (character, background, motives or circumstances) rather than the reasoning.
2. The attack is offered as a reason to reject that person's claim or argument.
3. The fact about the person is irrelevant to whether the claim is true.

**Not this fallacy:** Questioning a witness's honesty or expertise when the claim rests on their own testimony or credentials, where the person's credibility really is the issue. Insults that are not used as a reason to reject an argument.

**Sources:** [IEP] "Ad Hominem" makes relevance the test: the same personal fact can be irrelevant to one claim and relevant to another. [SEP] sections 1 and 2.7 note that ad hominem arguments are sometimes fair and sometimes fallacious. [Walton 1998].

## straw man

**Definition:** Misrepresenting an opponent's position as a weaker or more extreme one, refuting that version, and treating the real position as refuted.

**Conditions:**
1. The speaker attributes a position to an opponent.
2. The attributed position is clearly a distortion, exaggeration or caricature of what the opponent holds.
3. The speaker attacks the distorted version and presents that as defeating the opponent.

**Not this fallacy:** A fair summary or paraphrase of the opponent's view, even a blunt one. Drawing out a consequence the opponent's view really does commit them to. Criticising a view without attributing it to anyone.

**Sources:** [SEP] sections 1 and 2.5 treat it as a kind of ignoratio elenchi with two faults: the opponent does not hold the distorted view, and refuting it does not refute theirs. [IEP] "Straw Man". [Walton 1995] lists it among paralogisms.

## false dilemma

**Definition:** Presenting a limited set of options, usually two, as the only ones when there are others, to push the listener towards one of them.

**Conditions:**
1. The speaker presents a small set of options as exhaustive ("either ... or ...", "the only choice is ...").
2. There are obvious, reasonable options that are left out, or the options are presented as exclusive when they are not.
3. The restricted choice is used to support a conclusion, usually by rejecting all but one option.

**Not this fallacy:** A choice that really is exhaustive, such as yes or no, or do it or don't. Saying that two options are the main ones being considered without claiming they are the only ones.

**Sources:** [IEP] "False Dilemma" and "Black-or-White" make an unfair menu of options the test, and say a plain yes or no question is not fallacious. [Conces and Walters 2023] analyse it as an argument whose disjunctive premise is false. Note: some writers distinguish a "false dichotomy" (the false either-or claim) from a "false dilemma" (the argument built on it). Bluff flags only the argument, which is the stricter reading.

## slippery slope

**Definition:** Arguing that a first step will lead through a chain of further steps to a bad outcome, when the chain's likelihood is exaggerated and not supported.

**Conditions:**
1. The speaker argues against a step because it will lead, through one or more further steps, to a bad outcome.
2. The links in the chain are asserted, not supported by evidence or explanation.
3. The bad outcome is presented as likely or certain, when the chain makes it at best unlikely.

**Not this fallacy:** A chain of consequences where each step is backed by evidence, precedent or a stated mechanism. Warning that a step has a known, direct risk.

**Sources:** [IEP] "Slippery Slope" says these arguments are not fallacious by form, and their strength depends on the probability of each step, which compounds. [SEP] sections 1 and 3.3. [Govier 1982].

## appeal to authority

**Definition:** Treating a claim as established because someone said it, when that person is not a genuine, relevant authority on the matter, or when the appeal is misused.

**Conditions:**
1. The main support offered for the claim is that a person or body asserts it.
2. The cited source is not an expert in the relevant field, or is a celebrity or office-holder speaking outside their expertise, or relevant experts clearly disagree and that disagreement is hidden.
3. The appeal is presented as settling the matter.

**Not this fallacy:** Citing a relevant expert or expert body on a question in their field, such as a scientific consensus on a scientific question. Most reliance on expertise is reasonable.

**Sources:** [IEP] "Appeal to Authority" says most such reasoning is not fallacious, and gives the failures: no relevant expertise, an untrustworthy source, a misquotation, or disagreement among authorities. [SEP] section 3.6 sets out [Walton 1995]'s scheme for appeal to expert opinion, with critical questions such as whether the person really is an expert in the field.

## appeal to emotion

**Definition:** Using pity, fear, anger, pride or similar feelings in place of reasons, so that the feeling does the work of the evidence for a claim.

**Conditions:**
1. The speaker arouses or invokes a strong emotion.
2. The emotion is offered as the reason to accept a factual claim or conclusion.
3. The emotion has no bearing on whether that claim is true, and no relevant reasons are given alongside it.

**Not this fallacy:** Emotional language alongside real reasons. Describing harm or suffering that is itself relevant to a practical decision. Expressing feelings without drawing a conclusion from them. Arguing that something is popular, which is a different fallacy (appeal to popularity) and not on this list.

**Sources:** [IEP] "Appeal to Emotions" says using emotion in argument is not wrong in itself, and the fallacy is accepting a claim on the strength of the feeling. [SEP] section 1 notes that pity can be relevant in practical reasoning and is more likely fallacious in reasoning about what is true. Note: the sources treat appeals to pity, fear and popularity as separate fallacies. Bluff groups pity and fear here and leaves popularity out, as the stricter reading.

## circular reasoning

**Definition:** Supporting a conclusion with premises that assume it, so the argument gives no independent reason to believe it.

**Conditions:**
1. The speaker offers a premise or reason for a conclusion.
2. The premise restates the conclusion, or cannot be accepted without already accepting it.
3. Nothing independent of the conclusion is offered in support.

**Not this fallacy:** A premise that can be known independently of the conclusion, even if the argument is short. Repeating a claim for emphasis without offering the repetition as a reason. Definitions that refer to each other in a large, informative network.

**Sources:** [SEP] sections 1, 2.1 and 3.5 (begging the question, petitio principii), including the view that an argument begs the question when its premises cannot be known independently of its conclusion. [IEP] "Circular Reasoning" and "Begging the Question", which note that large, informative circles are not fallacious.

## hasty generalisation

**Definition:** Drawing a general conclusion about a whole group from too few or unrepresentative cases.

**Conditions:**
1. The speaker states a general conclusion about a group or kind.
2. The only support given is one or a few cases, or cases that are clearly unrepresentative.
3. The conclusion is stated more strongly than those cases can support, such as "all" or "always".

**Not this fallacy:** A generalisation backed by large or systematic evidence, such as a survey or study. A cautious claim about some cases ("some", "in my experience"). An anecdote offered as an example, not as proof.

**Sources:** [IEP] "Hasty Generalization" and "Jumping to Conclusions": the sample is too small for the strength of the conclusion, and a quick conclusion is only a fault when better evidence was reasonably available. [SEP] sections 2.3 and 2.8 (imperfect enumeration and Mill's fallacies of generalisation). [Walton 1995] classes it among sophisms.

## red herring

**Definition:** Bringing in an irrelevant topic to divert attention from the issue under discussion, and treating the diversion as if it settled that issue.

**Conditions:**
1. There is an identifiable issue or question under discussion.
2. The speaker shifts to a different topic that does not bear on that issue.
3. The shift is used to avoid, close or answer the original issue.

**Not this fallacy:** Raising a related point that does bear on the issue. Openly changing the subject without suggesting the original issue is settled. Answering a different question that was actually asked.

**Sources:** [IEP] "Red Herring" and "Beside the Point". [SEP] sections 1 and 2.1 discuss the parent fallacy, ignoratio elenchi (irrelevant conclusion).

## tu quoque

**Definition:** Rejecting someone's claim or advice because the person does not follow it themselves or has done the same thing.

**Conditions:**
1. The speaker points out that the other person acts against, or once acted against, their own claim or advice.
2. That inconsistency is offered as a reason to reject the claim or advice itself.

**Not this fallacy:** Pointing out hypocrisy or inconsistency as a fact about the person, without rejecting their claim on that basis. Asking someone to explain the inconsistency. Questioning whether they are sincere, as long as their claim is not dismissed for it.

**Sources:** [IEP] "Tu Quoque" says it is a form of circumstantial ad hominem, and that hypocrisy is a reason for suspicion but not enough to reject the reasoning. [SEP] section 1 describes it as rejecting advice because the adviser does not follow it, although the advice's merit does not depend on the adviser.

## no true Scotsman

**Definition:** Protecting a generalisation from a counterexample by redefining the group, without principle, so that the counterexample no longer counts.

**Conditions:**
1. The speaker holds a general claim about a group.
2. A counterexample is raised or is plainly in view.
3. The speaker excludes the counterexample by redefining the group, for example "no real X would do that", with no independent standard for the exclusion.

**Not this fallacy:** Excluding a case using a definition that was stated before the counterexample and applies independently, such as a rule of membership. Saying that someone does not meet a clear, published standard.

**Sources:** [IEP] "No True Scotsman" calls it a form of ad hoc rescue. [Flew 1975] named and analysed it. Note: secondary sources disagree on whether Flew first described it in 1975 or in an earlier book. This does not affect the definition.

## post hoc

**Definition:** Concluding that one event caused another only because it came before it.

**Conditions:**
1. The speaker claims or implies that A caused B.
2. The main support given is that B followed A.
3. No other evidence for the causal link is offered, and other explanations are not addressed.

**Not this fallacy:** A causal claim that is supported by a mechanism, a controlled study or repeated, systematic evidence. Simply reporting that one thing happened after another, without claiming that one caused the other.

**Sources:** [IEP] "Post Hoc" says that correlation can be good evidence of causation, and the fallacy is making the causal leap hastily. [SEP] sections 1 and 3.3 note that other causes may be responsible, and include Mill's treatment. [Walton 1995] lists false cause among paralogisms.
