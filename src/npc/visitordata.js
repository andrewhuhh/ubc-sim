export const VISITOR_ROLES = {
  walker: {
    ages: ['teen', 'adult', 'adult', 'elder'],
    talk: [
      'This is {dog}. Offer a hand and let the nose do the rest.',
      '{dog} has a favourite stick. It changes about every thirty seconds.',
      'We do this loop backwards sometimes. Same smells, whole new walk.',
      'I thought I picked the route. Apparently {dog} has other plans.',
      'If you hear me say “home,” watch those ears.',
      'A squirrel once crossed here. {dog} checks every single time.',
      'I used to count steps. Now I count sniff stops.',
      'You can say hello. {dog} likes meeting the regulars.',
    ],
    ambient: ['Easy, {dog}.', 'Whatever you found, leave it.', 'There you go, good dog.', 'Come on, nose. Feet too.'],
  },
  neighbour: {
    ages: ['adult', 'elder'],
    talk: [
      'I live close enough to walk here for coffee. Getting home before it goes cold is the trick.',
      'I take a different turn on every walk. Still end up on Main Mall.',
      'I know the paths by the trees better than by their names.',
      'The best bit of my commute is the bit I do on foot.',
      'Someone asked me for directions yesterday. First time I felt like a local.',
      'If I sit on a bench now, my errands aren’t getting done.',
      'I keep meaning to draw a little map for people who come to visit.',
    ],
    ambient: ['Might take the long way.', 'Keys, wallet… yes, both.', 'One more block.'],
  },
  sketcher: {
    ages: ['teen', 'adult', 'elder'], pack: 1,
    talk: [
      'I draw rooflines first. Otherwise the buildings come out shorter and shorter.',
      'I brought three pencils and no sharpener. Bold artistic choice.',
      'See how the gaps between branches make shapes of their own?',
      'My sketchbook has about twelve first attempts at the clock tower.',
      'Trees make patient models. Crows do not.',
      'I leave people until last. By then they’ve usually walked off.',
      'A crooked line is fine. It’s the five lines trying to fix it that give me away.',
    ],
    ambient: ['That would fit on half a page.', 'Start with the big shapes.', 'Where did I put that pencil?'],
  },
  commuter: {
    ages: ['adult'], tops: [1, 2], pack: 1,
    talk: [
      'I don’t run for buses anymore. Well, not where anyone can see.',
      'I can tell which pocket my pass is in by which one I check last.',
      'This walk counts as the quiet part of my shift.',
      'I switch shoes for the walk. The other pair lives in my bag.',
      'Every shortcut I’ve tried has added a minute.',
      'I leave enough time to miss one bus. It makes the whole walk nicer.',
      'I’m trying not to check the time until I get to the stop.',
    ],
    ambient: ['Pass is in the front pocket.', 'Still on time.', 'No need to rush.'],
  },
  parent: {
    ages: ['adult', 'adult', 'elder'],
    talk: [
      'We agreed on one treasure to take home. I should have put a size limit on that.',
      'The route takes ten minutes by myself and an entire expedition with company.',
      'We’re letting little feet pick the pace.',
      'Every bench is a possible snack stop. I’m learning the rules.',
      'I promised we could stop and look at anything interesting. That includes gravel.',
      'Turns out counting steps works better when everyone agrees what comes after twelve.',
      'I used to walk right past all the things I get shown now.',
    ],
    ambient: ['Let’s stick together.', 'Show me what you found.', 'We have time to look.', 'Snack break in a bit.'],
  },
  familyKid: {
    ages: ['kid'],
    talk: [
      'I’m picking a pebble to take home. Only one. It’s a big decision.',
      'I can walk all the way back. Unless I get tired.',
      'I’m in charge of spotting birds.',
      'Do you think the fountain ever gets thirsty?',
      'I found a leaf as big as my face once.',
      'We’re exploring. That means you get to stop a lot.',
      'I know a shortcut but I’m not allowed to be in charge of it.',
    ],
    ambient: ['Wait, look at this!', 'Does this one count?', 'I can skip that far.'],
  },
  stroller: {
    ages: ['adult'],
    talk: [
      'We finally got a nap going. I’m not risking a change of speed.',
      'I know this place by which paths are smooth enough for small wheels.',
      'A minute ago I was singing to the stroller. I forgot to stop.',
      'The baby packs light. Somehow I don’t.',
      'We’re taking the scenic route. The direct one has steps.',
      'These wheels have covered more of campus than I did as a student.',
      'If I stand still too long, the reviews from my passenger get pretty loud.',
    ],
    ambient: ['Easy over the bump.', 'Still asleep? Good.', 'Round we go.', 'Nearly lost a little sock there.'],
  },
  walkingFriend: {
    ages: ['elder'],
    talk: [
      'We walk together so neither of us can talk the other into staying home.',
      'We take turns choosing the route. No votes on the way back.',
      'We’ve been arguing about the best bakery since the start of this walk.',
      'Good company makes the uphill bits seem shorter.',
      'We have a standing appointment. No phones required.',
      'Same walk, different stories. Occasionally the same stories too.',
      'Our only rule is that either of us can call a bench break.',
    ],
    ambient: ['Now, where was I?', 'Your turn to pick a route.', 'Tell me how that turned out.'],
  },
  teenFriend: {
    ages: ['teen'], tops: [0, 1, 1],
    talk: [
      'We’re trying to get one decent group photo. Nobody blinks at the same time.',
      'We agreed to split fries. We did not agree on the ratio.',
      'My friends let me pick the music but not the volume.',
      'Our group chat is mostly pictures of where we said we’d meet.',
      'We’re killing time. Pretty good at it, honestly.',
      'We all know a shortcut and none of them are the same one.',
      'We came out for a walk because nobody could pick a movie.',
      'The best part of walking with friends is that getting lost counts as hanging out.',
    ],
    ambient: ['Send me that one.', 'Wait, start the story again.', 'Okay, who’s picking lunch?', 'No, the other left.'],
  },
  applicant: {
    ages: ['teen'], pack: 1,
    talk: [
      'I brought my parent along to see where I might study.',
      'I have a list of questions. Number one is how far apart classes can be.',
      'In the pictures the library looked small. It is not small.',
      'I’m trying to picture an ordinary Tuesday here, not just the first day.',
      'I like seeing the paths between the buildings. The brochure skips those.',
      'I want to check out the Nest before we head home.',
      'My parent has taken more photos of me than of campus.',
    ],
    ambient: ['Can we go look over there?', 'That was on the map.', 'One more stop before we go?'],
  },
  tourParent: {
    ages: ['adult', 'elder'],
    talk: [
      'I’m here to look at campus with my teen. Trying very hard not to answer all the questions.',
      'I was put in charge of pictures. I take my duties seriously.',
      'We’ve got the brochure, but it’s nicer to see the place on foot.',
      'I’m interested in the bus route. My kid is interested in lunch.',
      'We’re leaving a bit of the visit unplanned. That’s where the good questions come up.',
      'I’m letting my kid steer. Even when we go around the same block twice.',
      'There’ll be plenty to talk about on the way home.',
    ],
    ambient: ['Want a picture here?', 'You pick the next stop.', 'Yes, there’s time to look.'],
  },
  watcher: {
    ages: ['adult', 'adult', 'elder'],
    talk: [
      'I’m keeping score. Nobody’s told me what the points are for.',
      'They taught me the rules and then immediately changed them.',
      'I brought snacks. That makes me a very popular referee.',
      'Notice how “one more round” starts the count over?',
      'This is my favourite spectator sport. No ticket required.',
      'We came out to burn off some energy. I may be the only one getting tired.',
      'I leave the refereeing to them unless somebody needs a shoelace tied.',
    ],
    ambient: ['Plenty of room over here!', 'Shoelaces still tied?', 'Give each other some space.'],
  },
  tag: {
    ages: ['kid'],
    talk: [
      'We’re playing tag. You’re safe because you’re not playing.',
      'You can’t just say you’re on base. You have to touch it.',
      'I have a trick. I look left and then I don’t go left.',
      'We had a time-out to decide what time-out means.',
      'I’m saving my really fast running for later.',
      'The trick is not laughing. They can hear you laughing.',
      'If my shoe comes untied it’s an automatic pause.',
    ],
    ambient: ['Tag, you’re it!', 'No tag-backs!', 'Bet you can’t catch me!', 'Too slow!', 'Ready? Go!'],
  },
  ball: {
    ages: ['kid'],
    talk: [
      'We’re trying to pass it to everybody without stopping.',
      'I can kick with both feet. Just not equally straight.',
      'If the ball goes miles away it’s still technically a pass.',
      'We made a rule that everybody gets a turn.',
      'I’m practicing a fancy kick. It looks normal so far.',
      'My best pass was by accident. Still counted!',
      'Want to see how high the next one goes?',
    ],
    ambient: ['Over here!', 'Nice kick!', 'Pass it back!', 'I’m open!', 'Got it!'],
  },
};

export const DOG_HELLOS = ['Woof!', '*happy wag*', 'Arf!', '*leans into your hand*', '*sniffs your sleeve*', '*tail thumps*'];

export function walkingKind(hour, wet, rand = Math.random) {
  const day = hour >= 8 && hour < 20;
  const awake = hour >= 6 && hour < 22;
  const family = day && !wet ? 2 : 0.4;
  const choices = [['dog', 3], ['neighbour', 1.6], ['commuter', 1.4]];
  if (awake) choices.push(['elders', 1], ['teens', 1.2], ['parentKid', family], ['family', family], ['stroller', family / 2]);
  if (day) choices.push(['tour', 1.2]);
  if (day && !wet) choices.push(['sketcher', 1]);
  let roll = rand() * choices.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [kind, weight] of choices) if ((roll -= weight) < 0) return kind;
  return choices.at(-1)[0];
}

export function walkingParty(kind, rand = Math.random) {
  const member = (role, lat = 0, pose = 0, along = 0) => ({ role, lat, pose, along });
  switch (kind) {
    case 'dog': return [member('walker', 0, 4)];
    case 'parentKid': return [member('parent', -0.22, 1), member('familyKid', 0.28, 2)];
    case 'family': {
      const pram = rand() < 0.4;
      const members = [member(pram ? 'stroller' : 'parent', -0.4, pram ? 3 : 0), member('parent', 0.35, 1), member('familyKid', 0.82, 2)];
      if (rand() < 0.6) members.push(member('familyKid', 0, 0, -1.1));
      return members;
    }
    case 'stroller': return [member('stroller', 0, 3)];
    case 'elders': return [member('walkingFriend', -0.33), member('walkingFriend', 0.33)];
    case 'tour': return [member('applicant', -0.33), member('tourParent', 0.33)];
    case 'teens': {
      const n = rand() < 0.4 ? 3 : 2;
      return Array.from({ length: n }, (_, i) => member('teenFriend', (i - (n - 1) / 2) * 0.62, 0, (rand() - 0.5) * 0.5));
    }
    default: return [member(kind, (rand() - 0.5) * 0.6)];
  }
}
