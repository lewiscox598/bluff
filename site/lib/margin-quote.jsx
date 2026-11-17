// A small marked quote with Bluff's margin note beside it: the brand's signature, carried onto the pages after
// the home page (task P4-06, from the fresh-eyes review). Server-rendered and static. Every quote is invented
// and attributed to nobody; each note says "possible", like the product.
import './margin-quote.css';

const QUOTES = {
  'sign-up': ['“No sensible person would ever ', 'disagree with this plan', '.”', 'Possible no true Scotsman', 'It defines sensible as agreeing, so no one who disagrees can count.'],
  'log-in': ['“You were wrong about the budget, ', 'so you’re wrong about this too', '.”', 'Possible ad hominem', 'Being wrong once says nothing about whether this point holds.'],
  pricing: ['“I tried one subscription and it was useless, ', 'so they all are', '.”', 'Possible hasty generalisation', 'One case is a small base for a claim about all of them.'],
  'not-found': ['“The link broke after the update, ', 'so the update broke it', '.”', 'Possible post hoc', 'Coming after something isn’t the same as being caused by it.'],
};

export function MarginQuote({ name }) {
  const [before, marked, after, kind, reason] = QUOTES[name];
  return (
    <figure className="margin-quote" aria-label="An example of a Bluff note">
      <blockquote className="margin-quote__words speech">{before}<span className="margin-quote__mark">{marked}</span>{after}</blockquote>
      <figcaption className="margin-quote__note">
        <span className="margin-quote__leader" aria-hidden="true"></span>
        <span className="margin-quote__kind">{kind}</span>
        <span className="margin-quote__reason">{reason}</span>
        <span className="margin-quote__meta">An invented example</span>
      </figcaption>
    </figure>
  );
}
