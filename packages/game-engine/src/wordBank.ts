import type { Difficulty } from '@playverse/shared';

export interface WordEntry {
  word: string;
  definition: string;
  /** Ordered from vague to revealing. */
  clues: string[];
  category: string;
  difficulty: Difficulty;
  /** Alternative spellings accepted as correct. */
  accepted: string[];
}

type Row = [word: string, category: string, definition: string, c1: string, c2: string, c3: string, ...accepted: string[]];

const EASY: Row[] = [
  ['apple', 'food', 'A round fruit with red or green skin and a crisp white inside.', 'It grows on a tree.', 'Keeps the doctor away, they say.', 'A fruit that shares its name with a phone maker.'],
  ['river', 'nature', 'A large natural stream of water flowing to the sea or a lake.', 'It always runs but never walks.', 'It has banks but no money.', 'The Nile and the Amazon are famous ones.'],
  ['piano', 'music', 'A large keyboard instrument with black and white keys.', 'It has 88 of something.', 'Hammers strike strings inside it.', 'A grand one fills a concert hall.'],
  ['tiger', 'animals', 'A large wild cat with orange fur and black stripes.', 'A solitary hunter of Asian forests.', 'The biggest of the big cats.', 'Its coat is striped orange and black.'],
  ['bread', 'food', 'A baked food made from flour, water and yeast.', 'It rises before it is finished.', 'Sliced for toast and sandwiches.', 'A baker sells it in loaves.'],
  ['cloud', 'nature', 'A visible mass of water droplets floating in the sky.', 'It drifts overhead.', 'It can be fluffy or stormy.', 'Rain falls from it.'],
  ['chair', 'home', 'A seat for one person with a back and usually four legs.', 'It has legs but cannot walk.', 'You pull it up to a table.', 'You sit on it.'],
  ['guitar', 'music', 'A stringed instrument played by strumming or plucking.', 'It has a neck and a body.', 'Usually six strings.', 'Rock bands have a lead and a bass one.'],
  ['planet', 'space', 'A large body that orbits a star.', 'There are eight in our neighbourhood.', 'It travels around a star.', 'Mars and Venus are examples.'],
  ['window', 'home', 'An opening in a wall fitted with glass to let in light.', 'You can see through it.', 'It may have a sill and a pane.', 'Open it to let fresh air in.'],
  ['garden', 'nature', 'A piece of ground where flowers or vegetables are grown.', 'It needs watering.', 'Often found behind a house.', 'Flowers and vegetables grow here.'],
  ['rocket', 'space', 'A vehicle that travels into space using powerful engines.', 'It leaves with a countdown.', 'It burns fuel to escape gravity.', 'It carries astronauts into orbit.'],
  ['pirate', 'people', 'A person who attacks and robs ships at sea.', 'Fond of maps marked with an X.', 'May wear an eyepatch.', 'A sea robber who hunts for treasure.'],
  ['castle', 'places', 'A large fortified building with thick walls and towers.', 'Surrounded by a moat, perhaps.', 'Kings and queens lived in one.', 'A fortress with towers and a drawbridge.'],
  ['bridge', 'places', 'A structure built over a river or road so people can cross.', 'It connects two sides.', 'Cars and trains go over it.', 'It spans a river.'],
  ['candle', 'home', 'A stick of wax with a wick that gives light when burning.', 'It gets shorter as it works.', 'Found on a birthday cake.', 'Wax with a wick you can light.'],
  ['rabbit', 'animals', 'A small furry animal with long ears that hops.', 'It lives in a burrow.', 'Loves carrots in cartoons.', 'A hopping animal with long ears.', 'bunny'],
  ['doctor', 'people', 'A person trained to treat people who are ill.', 'Works in a clinic or hospital.', 'Uses a stethoscope.', 'You visit one when you are sick.'],
  ['orange', 'food', 'A round citrus fruit with a thick peel.', 'A colour and a fruit.', 'Full of vitamin C.', 'Its juice is a breakfast classic.'],
  ['winter', 'nature', 'The coldest season of the year.', 'Days are at their shortest.', 'Time for coats and scarves.', 'The season of snow.'],
  ['pencil', 'school', 'A thin wooden tool with a graphite core used for writing.', 'It gets sharpened.', 'Mistakes can be rubbed out.', 'You write or draw with it.'],
  ['monkey', 'animals', 'A primate with a long tail that climbs trees.', 'A clever tree climber.', 'It swings from branch to branch.', 'It loves bananas.'],
  ['school', 'places', 'A place where children go to learn.', 'It has bells and breaks.', 'Teachers work here.', 'Pupils attend classes here.'],
  ['pillow', 'home', 'A soft cushion for resting your head in bed.', 'It lives on a bed.', 'Filled with feathers or foam.', 'You rest your head on it at night.'],
  ['cookie', 'food', 'A small sweet baked treat.', 'Often comes with chocolate chips.', 'It can crumble.', 'A sweet biscuit you dunk in milk.', 'biscuit'],
  ['button', 'objects', 'A small disc used to fasten clothes, or something you press.', 'Shirts have a row of them.', 'It goes through a hole.', 'You press one to ring a doorbell.'],
  ['island', 'places', 'A piece of land surrounded by water.', 'You need a boat to reach it.', 'Castaways get stranded on one.', 'Land with water on all sides.'],
  ['dragon', 'fantasy', 'A mythical winged reptile that breathes fire.', 'It guards a hoard of gold.', 'Knights are sent to slay it.', 'A fire-breathing beast with wings.'],
  ['rainbow', 'nature', 'An arc of colours in the sky caused by sunlight and rain.', 'It appears after a shower.', 'It has seven colours.', 'A pot of gold waits at its end.'],
  ['kitchen', 'home', 'The room where food is prepared and cooked.', 'It can get hot in here.', 'Home to the oven and the sink.', 'The room where you cook.'],
  ['balloon', 'objects', 'A thin rubber bag filled with air or gas.', 'It can pop.', 'Seen at birthday parties.', 'Fill it with helium and it floats.'],
  ['penguin', 'animals', 'A black-and-white seabird that cannot fly.', 'It waddles.', 'It lives where it is very cold.', 'A flightless bird of Antarctica.'],
  ['blanket', 'home', 'A large piece of soft cloth used to keep warm.', 'It covers you.', 'Found on a bed or a sofa.', 'You pull it up when you are cold.'],
  ['soccer', 'sports', 'A team sport where players kick a ball into a goal.', 'Eleven players a side.', 'Only the goalkeeper may use hands.', 'The World Cup is its biggest prize.', 'football'],
  ['camera', 'objects', 'A device for taking photographs.', 'It has a lens.', 'Say cheese!', 'It takes pictures.'],
  ['forest', 'nature', 'A large area covered with trees.', 'Home to deer and owls.', 'You can get lost among the trunks.', 'A big area full of trees.', 'woods'],
];

const MEDIUM: Row[] = [
  ['compass', 'objects', 'An instrument with a magnetic needle that shows direction.', 'Explorers rely on it.', 'Its needle always knows the way.', 'It points north.'],
  ['volcano', 'nature', 'A mountain that can erupt with lava and ash.', 'It may sleep for centuries.', 'It has a crater on top.', 'It erupts with molten lava.'],
  ['lantern', 'objects', 'A portable lamp with a protective case.', 'It is carried by a handle.', 'Campers hang one in the tent.', 'A lamp with a cover to shield the flame.'],
  ['whisper', 'actions', 'To speak very softly using breath rather than voice.', 'Used for secrets.', 'Quieter than a murmur.', 'To speak very quietly.'],
  ['journey', 'travel', 'An act of travelling from one place to another.', 'It begins with a single step.', 'It has a start and a destination.', 'A long trip.', 'trip', 'voyage'],
  ['harvest', 'nature', 'The gathering of ripe crops from the fields.', 'It happens in autumn.', 'Farmers work hardest at this time.', 'Gathering in the crops.'],
  ['puzzle', 'games', 'A game or problem that tests ingenuity.', 'It can be solved.', 'It may come in a thousand pieces.', 'A jigsaw is one kind.'],
  ['shadow', 'nature', 'A dark shape made when something blocks the light.', 'It follows you everywhere.', 'It is longest at sunset.', 'The dark shape you cast on the ground.'],
  ['anchor', 'travel', 'A heavy object dropped to keep a ship in place.', 'It is thrown overboard on purpose.', 'It is attached to a long chain.', 'It stops a ship from drifting.'],
  ['mirror', 'home', 'A glass surface that reflects images.', 'It shows the truth, reversed.', 'Breaking one is bad luck.', 'You see your reflection in it.'],
  ['glacier', 'nature', 'A slow-moving mass of ice formed from packed snow.', 'It moves, but very slowly.', 'It carves valleys over centuries.', 'A river of ice.'],
  ['orchestra', 'music', 'A large group of musicians playing together.', 'It needs a conductor.', 'Strings, brass, woodwind and percussion.', 'It performs symphonies.'],
  ['telescope', 'space', 'An instrument that makes distant objects look nearer.', 'Galileo pointed one upward.', 'It uses lenses or mirrors.', 'Astronomers look at stars through it.'],
  ['library', 'places', 'A building that holds books for people to read or borrow.', 'Silence is expected.', 'You need a card to borrow.', 'A building full of books.'],
  ['passport', 'travel', 'An official document needed for travelling abroad.', 'It gets stamped.', 'Shown at border control.', 'You need it to enter another country.'],
  ['lighthouse', 'places', 'A tower with a bright light that guides ships.', 'It stands by the sea.', 'Its beam sweeps through the night.', 'A tower that warns ships of rocks.'],
  ['avalanche', 'nature', 'A mass of snow sliding rapidly down a mountain.', 'A danger for skiers.', 'It can be set off by a loud noise.', 'A sudden slide of snow down a slope.'],
  ['dinosaur', 'animals', 'An extinct reptile that lived millions of years ago.', 'Known only from fossils.', 'Wiped out by an asteroid.', 'T. rex was one.'],
  ['treasure', 'objects', 'A collection of valuable things such as gold and jewels.', 'It may be buried.', 'Kept in a chest.', 'Pirates hunt for it.'],
  ['umbrella', 'objects', 'A folding canopy that protects from rain.', 'It opens and closes.', 'Bad luck to open one indoors.', 'It keeps you dry in the rain.'],
  ['mountain', 'nature', 'A very high natural rise of the land.', 'Climbers aim for its summit.', 'It has a peak, often snowy.', 'Everest is the tallest.'],
  ['language', 'ideas', 'A system of words used by people to communicate.', 'You can be fluent in one.', 'It has grammar and vocabulary.', 'French and Urdu are examples.'],
  ['festival', 'events', 'A day or period of celebration.', 'There may be music and food.', 'It draws a crowd.', 'A special time of celebration.'],
  ['skeleton', 'body', 'The frame of bones supporting a body.', 'It holds you up.', 'It has 206 parts in an adult.', 'All the bones in your body.'],
  ['calendar', 'objects', 'A chart showing the days, weeks and months of a year.', 'It hangs on a wall.', 'It has twelve pages.', 'It shows dates and months.'],
  ['dolphin', 'animals', 'An intelligent sea mammal with a beak-like snout.', 'It breathes air but lives in water.', 'It clicks and whistles.', 'A playful sea mammal that leaps from the waves.'],
  ['pyramid', 'places', 'A huge stone structure with triangular sides.', 'A tomb for a pharaoh.', 'Found at Giza.', 'A monument with four triangular faces.'],
  ['thunder', 'nature', 'The loud rumble that follows lightning.', 'You hear it after a flash.', 'It rolls and claps.', 'The sound of a storm.'],
  ['captain', 'people', 'The person in command of a ship or team.', 'Wears the armband.', 'Goes down with the ship.', 'The leader of a crew or team.'],
  ['diamond', 'objects', 'A very hard, clear precious stone.', 'Formed under great pressure.', 'The hardest natural material.', 'A sparkling gem in an engagement ring.'],
  ['mystery', 'ideas', 'Something that is difficult or impossible to explain.', 'Detectives love one.', 'It needs solving.', 'A puzzling, unexplained thing.'],
  ['gravity', 'science', 'The force that pulls objects toward each other.', 'It keeps your feet on the ground.', 'Newton noticed it with an apple.', 'The force that makes things fall.'],
  ['octopus', 'animals', 'A sea animal with a soft body and eight arms.', 'It squirts ink.', 'It has three hearts.', 'A sea creature with eight arms.'],
  ['bicycle', 'travel', 'A two-wheeled vehicle moved by pedalling.', 'It has a chain and a saddle.', 'You balance on two wheels.', 'You pedal it.', 'bike'],
  ['sandwich', 'food', 'Two slices of bread with a filling between them.', 'Named after an English earl.', 'A lunchbox favourite.', 'Bread, filling, bread.'],
  ['painting', 'art', 'A picture made using paint.', 'It hangs in a gallery.', 'Made with a brush on canvas.', 'The Mona Lisa is a famous one.'],
];

const HARD: Row[] = [
  ['labyrinth', 'places', 'A complicated network of passages; a maze.', 'Easy to enter, hard to leave.', 'The Minotaur lived in one.', 'Another word for a maze.'],
  ['nostalgia', 'ideas', 'A sentimental longing for the past.', 'Triggered by old songs and photos.', 'A bittersweet look backward.', 'A wistful longing for the good old days.'],
  ['silhouette', 'art', 'The dark outline of something against a lighter background.', 'All shape and no detail.', 'Seen against a sunset.', 'A dark outline of a figure.'],
  ['eclipse', 'space', 'The blocking of light from one celestial body by another.', 'Day briefly turns to night.', 'The Moon moves in front of the Sun.', 'Solar or lunar, it darkens the sky.'],
  ['mirage', 'nature', 'An optical illusion caused by hot air, often seen in deserts.', 'It is not really there.', 'Thirsty travellers are fooled by it.', 'An illusion of water in the desert.'],
  ['paradox', 'ideas', 'A statement that seems to contradict itself yet may be true.', 'This statement is false.', 'It defies logic.', 'A self-contradictory statement.'],
  ['quarantine', 'science', 'A period of isolation to prevent the spread of disease.', 'Originally forty days.', 'Keeps the sick apart.', 'Isolation to stop an infection spreading.'],
  ['archipelago', 'places', 'A group or chain of islands.', 'Indonesia is the largest.', 'Many pieces of land in one sea.', 'A chain of islands.'],
  ['metamorphosis', 'science', 'A complete change of form, as from caterpillar to butterfly.', 'A total transformation.', 'Tadpoles go through it.', 'How a caterpillar becomes a butterfly.'],
  ['constellation', 'space', 'A group of stars forming a recognisable pattern.', 'Ancient sailors navigated by them.', 'Orion is one.', 'A pattern of stars in the night sky.'],
  ['hurricane', 'nature', 'A violent tropical storm with very strong winds.', 'It has an eye.', 'It is given a human name.', 'A powerful tropical storm.', 'cyclone', 'typhoon'],
  ['algorithm', 'science', 'A step-by-step procedure for solving a problem.', 'A recipe for a computer.', 'It sorts, searches and recommends.', 'A set of rules a program follows.'],
  ['kaleidoscope', 'objects', 'A tube of mirrors and coloured pieces that makes changing patterns.', 'Turn it and the view changes.', 'Mirrors and coloured glass inside a tube.', 'A toy of ever-changing symmetrical patterns.'],
  ['philosophy', 'ideas', 'The study of the nature of knowledge, reality and existence.', 'Literally, the love of wisdom.', 'Socrates and Plato practised it.', 'The study of fundamental questions about existence.'],
  ['rhythm', 'music', 'A strong, regular repeated pattern of sound or movement.', 'A word with no standard vowel.', 'Drummers keep it.', 'The beat of the music.'],
  ['sphinx', 'fantasy', 'A mythical creature with a lion’s body and a human head.', 'It asks riddles.', 'A great statue guards Giza.', 'Half lion, half human.'],
  ['equinox', 'space', 'The time when day and night are of equal length.', 'It happens twice a year.', 'In March and September.', 'When day and night are equally long.'],
  ['chameleon', 'animals', 'A lizard that can change the colour of its skin.', 'Its eyes move independently.', 'A master of disguise.', 'A lizard that changes colour.'],
  ['tsunami', 'nature', 'A series of huge sea waves caused by an undersea earthquake.', 'It begins beneath the ocean.', 'A Japanese word meaning harbour wave.', 'A giant wave caused by an earthquake.'],
  ['hieroglyph', 'art', 'A picture symbol used in ancient Egyptian writing.', 'Carved on temple walls.', 'Decoded with the Rosetta Stone.', 'An ancient Egyptian picture symbol.', 'hieroglyphs', 'hieroglyphic'],
  ['pendulum', 'science', 'A weight hung so it swings freely back and forth.', 'Back and forth, back and forth.', 'It keeps a grandfather clock ticking.', 'A swinging weight in a clock.'],
  ['oxygen', 'science', 'The gas in air that living things need to breathe.', 'Element number eight.', 'Plants release it.', 'The gas we breathe to live.'],
  ['espionage', 'ideas', 'The practice of spying to obtain secret information.', 'Cloak and dagger work.', 'The trade of secret agents.', 'Another word for spying.'],
  ['symphony', 'music', 'A long piece of music for a full orchestra.', 'It has several movements.', 'Beethoven wrote nine.', 'A large work for orchestra.'],
];

function rows(list: Row[], difficulty: Difficulty): WordEntry[] {
  return list.map(([word, category, definition, c1, c2, c3, ...accepted]) => ({
    word, category, definition, clues: [c1, c2, c3], difficulty, accepted,
  }));
}

/** Curated built-in word bank. The server seeds the `word_bank` table from this and plays from the table. */
export const WORD_BANK: WordEntry[] = [...rows(EASY, 'easy'), ...rows(MEDIUM, 'medium'), ...rows(HARD, 'hard')];
