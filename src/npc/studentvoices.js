const voices = [
  {
    label: 'Bus commuter', fits: c => c.commuter,
    lines: ['My bus notes are legible right up until the first turn.', 'I pack lunch in a jar now. One leaky backpack was enough.', 'My timetable has a whole extra column for the trip home.', 'I keep a spare pair of socks in my bag. Bus-stop puddles.'],
  },
  {
    label: 'Residence newcomer', fits: c => !c.commuter && c.year === 1,
    lines: ['I finally know which washing machine eats socks.', 'We did a mug swap on my floor. Mine has somebody else’s dog on it.', 'I can find my room from the dining hall. Still working on the reverse.', 'Someone put a lending shelf by our door. So far it’s all tea.'],
  },
  {
    label: 'Rec regular', fits: c => c.gymRat,
    lines: ['My gym towel lives in my backpack. My notebook smells like laundry.', 'I write workouts in the margins of my planner.', 'I count the walk between lectures as my warm-up.', 'My favourite part of a workout is the stretch at the end.'],
  },
  {
    label: 'Night owl', fits: c => c.owl,
    lines: ['My best essay paragraph happened while I was brushing my teeth at midnight.', 'Campus sounds different after everyone goes home. You can hear your own keys.', 'My morning alarm is on the far side of the room. Deliberately.', 'I like a library table with a lamp. Makes the whole room feel smaller.'],
  },
  {
    label: 'Study-group organizer', fits: c => !!c.group,
    lines: ['My calendar invite has a photo of the door. Nobody gets lost twice.', 'We tried a colour-coded group calendar. Now we argue about colours.', 'I bring the blank index cards. Other people bring better questions.', 'I like explaining things out loud. Halfway through, I notice what I missed.'],
  },
  {
    label: 'Peer tutor', fits: c => c.year >= 3,
    lines: ['I keep the mistakes in my old notes. They’re the useful part when I tutor.', 'My first question is always “where did it stop making sense?”', 'I bought a tiny whiteboard for tutoring. It barely fits in my bag.', 'Yesterday someone explained it back to me better than I did.'],
  },
  {
    label: 'Field sketcher',
    lines: ['I draw the same tree every week. The branches are finally in the right places.', 'If I look like I’m staring, I’m probably trying to draw a window.', 'My sketchbook’s got a coffee ring around the clock tower.', 'I like drawing people waiting to cross. You only get ten seconds.'],
  },
  {
    label: 'Student radio volunteer',
    lines: ['I keep a list of songs exactly long enough for the walk between classes.', 'My first radio shift was mostly me forgetting to turn the mic on.', 'The best request I got last week was from somebody’s grandma.', 'I practise saying band names before my shift. Learned that one the hard way.'],
  },
  {
    label: 'Campus photographer',
    lines: ['I keep taking photos of wet pavement. The reflections beat the buildings.', 'I walked up Main Mall yesterday with the lens cap on. Whole roll saved.', 'I print my favourite shot each month. My wall’s up to November.', 'My camera strap squeaks. It ruins my chances with the crows.'],
  },
];

export function studentVoice(c) {
  const choices = voices.filter(v => !v.fits || v.fits(c));
  return choices[c.id % choices.length];
}

export function studentLine(c, mem, item, walking) {
  const turn = mem.greets || 0;
  if (mem.mood < -0.3) return ['I’d rather not talk.', 'Can you give me a little space?', 'Not now, please.'][(turn + c.id) % 3];
  const { lines } = c.voice;
  const voice = lines[(Math.floor(turn / 2) + c.id) % lines.length];
  if (!mem.met) return 'I’m ' + c.first + '. ' + voice;
  if (!(turn % 2)) return voice;
  const place = item?.place.label;
  const ix = (Math.floor(turn / 2) + c.id) % 3;
  switch (item?.activity) {
    case 'class': return [`I’ve got ${item.course} in ${place}. See you after?`, `I hope I packed the right notebook for ${item.course}.`, `Off to ${place} for ${item.course}. Got my last assignment back.`][ix];
    case 'friends': return [`I’m meeting ${item.friends}.`, `I told ${item.friends} I’d be at ${place}.`, `I’ve got a bit of time with ${item.friends} before we split up again.`][ix];
    case 'lunch': return ['I packed two forks and no spoon. Naturally, it’s soup.', 'Lunch break. My favourite gap in the timetable.', 'One more lecture on an empty stomach and everyone would hear it.'][ix];
    case 'read': return ['I’ve had the same page bookmarked all week.', 'Just one chapter. I say that every time.', 'A book and a patch of grass. That’s the afternoon sorted.'][ix];
    case 'gym': return [`I’m headed to ${place}. I remembered my shoes this time.`, 'I’ve got time for a workout between classes.', 'Trying to get a stretch in before I sit through another lecture.'][ix];
    case 'coffee': return [`Coffee run to ${place}. Want to walk with me?`, 'I washed my travel mug especially for this.', 'Going for coffee. The walk wakes me up as much as the drink.'][ix];
    case 'study': return [`I’m going to try ${place}. Fingers crossed for a free desk.`, 'I can read at home, but I only take good notes in the library.', 'Looking for a desk with an outlet and no wobble. Pick two, usually.'][ix];
    case 'home': if (walking) return c.commuter ? ['Heading for the bus. I’ve got a window-seat book.', 'Time to see how long the line at the loop is.', 'Done for the day. Next stop, bus loop.'][ix] : [`Heading back to ${c.res.name}. I left my charger there.`, `See you around ${c.res.name}?`, 'I’m going home. My backpack feels heavier on the return trip.'][ix];
  }
  return [`I’m studying ${c.major.name}. What brought you here?`, c.commuter ? 'I commute. If it won’t fit in my bag, it stays home.' : `I live in ${c.res.name}. It’s nice to walk home after a long day.`, voice][ix];
}
