// Moments that stop the fight for words: how each kind is headed, acted and scored, and what is said and answered in it
import type { SceneRules } from '../types';

export const SCENES: SceneRules = {
  rows: {
    rivalMet: { head: 'An old score', act: 'challenge', every: 200, cue: 'rival' },
    rivalMade: { head: 'You have made an enemy', act: 'challenge', every: 600, cue: 'rival' },
    felled: { head: 'Struck down by', act: 'challenge', every: 200, cue: 'dread' },
    mercy: { head: 'They beg for their life', act: 'plead', every: 400, cue: 'plea' },
    holdUp: { head: 'Stand and deliver', act: 'challenge', every: 200, cue: 'dread' },
    arrest: { head: 'Stopped by the watch', act: 'challenge', every: 600, cue: 'dread' },
    reckoning: { head: 'They have something to say', act: 'reproach', every: 200, cue: 'torn' },
  },
  near: 5,
  part: 14,
  party: 60,
  wait: 400,
  grace: 24,
  rival: {
    ask: {
      go: 'Run, then. I will not follow.',
      mock: 'Run, coward! Tell them who beat you!',
      halt: 'Drop it and kneel, and you live.',
      leave: 'Say nothing.',
      fight: 'Enough talk. Come on.',
    },
    yes: {
      go: ['You... Fine. Fine! This is not over.', 'I will not thank you for it.'],
      mock: ['Laugh while you can, {who}!', 'You will choke on that, {who}!'],
      halt: ['All right! All right. It is down. Look.', 'Enough... enough. I kneel.'],
    },
    no: ['Kneel? To you? Never!', 'So you can cut my throat? No!'],
    marks: { go: 'letGo', mock: 'mocked' },
    halt: { base: 0.05, charm: 0.06, hurt: 0.5 },
  },
  felled: {
    ask: { buy: 'Take my silver, all {n}. Leave me the rest.', defy: 'I will find you. Count on it.', leave: 'Say nothing.' },
    yes: { buy: ['Now that is sense, {who}. Keep your rags.', 'Silver will do. Stay down.'], defy: ['Ha! I will save you the walk, {who}. I will find you.', 'Big words from down there. I will be waiting.'] },
    marks: { buy: 'bought', defy: 'defied' },
  },
  mercy: {
    plea: ['Enough! I am done. Do not kill me.', 'Stop! Please! Look, it is down, I have nothing!', 'No more! I yield! I yield!', 'Wait! Wait. I do not want to die here.'],
    sub: 'Weapon down, on their knees',
    ask: { spare: 'Get up and go home.', leave: 'Say nothing.' },
    yes: ['Thank you... thank you.', 'I am going. I am going!'],
  },
  arrest: { sub: 'You owe {fine} silver here', leave: 'You will get nothing from me.' },
  holdUp: {
    lines: ['Far enough, {who}. Your silver or your blood.', 'Nice and slow now. The purse. Hand it over.', 'This is our road, {who}, and the toll is what you carry.', 'Do not reach for it. Just pay, and we all walk away.'],
    many: '{n} of them, weapons out',
    lone: 'One of them, weapon out',
    ask: {
      pay: 'Take {n} silver.',
      thing: 'Take my {item}.',
      daunt: 'Look at me. Do you want to find out?',
      empty: 'I have nothing. See for yourself.',
      leave: 'Come and take it.',
    },
    yes: {
      pay: ['Pleasure doing business. Off you go.', 'See? Nobody hurt. Move along.'],
      thing: ['That will do nicely.', 'Oh, I like that. Run along.'],
      daunt: ['...Not worth it. Come on, we are leaving.', 'Easy. Easy! We never saw you.'],
      empty: ['Not a coin? Gods, look at the state of you. Go on.', 'You are poorer than we are. Get out of here.'],
    },
    laugh: ['Ha! I do, as it happens.', 'You? Get them!'],
    fight: ['The hard way, then!', 'Your choice! Get them!'],
    journal: { pay: '{name} robbed you of {n} silver by {place}.', thing: '{name} robbed you of your {item} by {place}.' },
    marks: { pay: 'shook', thing: 'stripped' },
    share: 0.5,
    least: 5,
    daunt: { base: 0.3, charm: 0.06, odds: 1.4 },
  },
};
