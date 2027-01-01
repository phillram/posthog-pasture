import { hashUnit, pick } from "./random";

// Names for made-up people: an adjective, an animal and a number, such as
// `pasture_snowy_octopus_046`. Changing either list renames everyone who has a
// fixed name, and the warehouse would keep their old email.

export const ADJECTIVES = `
  swift brave golden silver scarlet cosmic fuzzy blazing stormy crimson turbo vivid ancient electric silent bold
  jade rusty marble velvet neon amber cobalt mossy mighty quiet plucky dapper jolly witty breezy frosty sunny
  dusty lazy nimble sleepy sneaky cheery prickly fluffy gentle sturdy snappy peppy hasty dizzy glossy snowy
  misty foggy cloudy rainy sandy rocky glassy copper bronze ruby emerald sapphire ivory onyx pearl ashen ember
  smoky dawn dusky twilight midnight mellow zesty spicy sour sweet salty minty lemony hazel walnut almond cedar
  willow oaken maple birch piney ferny lotus lilac indigo violet magenta teal charcoal ochre sepia tawny ginger
  regal humble active agile airy alert alpine amiable ample amused arctic artful autumn awake azure balmy
  bashful beaming blissful blooming blushing bouncy bright brisk bubbly bumpy buoyant burly bustling buttery
  calm candid caramel carefree caring cerulean charming chatty chilly chipper chirpy civil clever coastal comfy
  coral cordial courtly cozy crafty creamy crisp crunchy cuddly curious curly daring dashing dazzling dewy
  diligent dreamy drowsy eager early earnest easygoing elegant epic fabled faithful famous fancy fearless
  feathery festive fiery flaky fleet floral flowing folksy fond frank fresh friendly frilly fruity funny gallant
  genial giddy gleaming gleeful glowing graceful grand grateful groovy gusty handy happy hardy harmonic hearty
  helpful heroic honest hopeful huggable hushed icy jaunty jazzy jovial joyful jubilant jumpy keen kind kindly
  leafy lively lofty loyal lucky lunar lush majestic melodic merry mindful modest moonlit musical mustard neat
  noble nutty observant olive opal orderly outgoing papery patient peaceful peachy perky placid playful pleasant
  poetic polite polished prancing precious pristine proud punctual quaint quick quirky radiant rambling rapid
  ready relaxed restful roaming robust rosy rowdy royal rugged rustic saffron savvy scenic serene shaggy
  shimmering shiny silky silvery sincere skillful smiling smooth snug solar sparkling speckled speedy spirited
  spotted sprightly spry starry steady stellar stoic striped sugary sunlit supple tangy tender thankful
  thoughtful thrifty tidy tranquil trusty twinkling upbeat valiant vibrant wandering warm watchful wavy
  whimsical windy winter wise wistful wooden woolly zany zippy
`.trim().split(/\s+/);

export const ANIMALS = `
  hedgehog badger falcon rabbit otter porcupine marmot sparrow lynx wombat capybara penguin flamingo quokka
  axolotl narwhal platypus toucan gecko raccoon lemur panda koala sloth hippo rhino cheetah leopard tiger jaguar
  panther ocelot fox wolf coyote hyena mongoose meerkat ferret weasel beaver squirrel chipmunk hamster mole bat
  owl eagle hawk heron ibis stork pelican puffin albatross kiwi parrot macaw robin finch swallow magpie raven
  dove hummingbird kingfisher woodpecker peacock ostrich emu dolphin whale walrus seal manatee seahorse octopus
  squid crab lobster salamander newt frog chameleon iguana tortoise turtle cobra python mantis beetle butterfly
  dragonfly firefly cricket scorpion gazelle zebra giraffe kangaroo aardvark aardwolf addax agouti alpaca
  anchovy angelfish anole anteater antelope armadillo auk avocet babirusa bandicoot barracuda basilisk
  bassethound bear bee binturong bison blackbird bluebird bluejay boar bobcat bobolink bonobo bongo buffalo
  bullfinch bullfrog bumblebee bunting bushbaby bustard buzzard caiman camel canary caracal cardinal caribou
  cassowary cat caterpillar catfish centipede chaffinch chickadee chicken chinchilla cicada civet clam clownfish
  coati cockatiel cockatoo cod collie condor coot cormorant corgi cow crane crayfish crocodile crow cuckoo
  curlew cuttlefish dachshund dalmatian deer dhole dingo dipper dog donkey dormouse duck duckling dugong dunlin
  dunnock echidna eel egret eland elephant elk ermine fennec fieldfare flounder flycatcher fossa frigatebird
  galago gannet gar gaur genet gerbil gibbon goat goldfinch goldfish goose gopher gorilla goshawk grasshopper
  grebe greyhound grouse guanaco guineafowl gull guppy haddock halibut hare harrier hartebeest heifer hermitcrab
  herring hoopoe hornbill horse hoverfly husky hyrax ibex impala jackal jackdaw jackrabbit jay jellyfish jerboa
  kakapo katydid kestrel kinkajou kite kittiwake koi kookaburra kudu labrador ladybug langur lapwing lark
  lemming limpet linnet lion lionfish lizard llama loon lorikeet loris lovebird mackerel mallard mammoth manta
  margay marlin marten martin meadowlark merganser merlin millipede mink minnow mockingbird moose moth mouse
  mule muskox muskrat mussel nautilus nightingale nightjar numbat nuthatch nyala okapi opossum orangutan orca
  oriole oryx osprey ox oyster pangolin parakeet partridge peccary perch petrel pheasant pig pigeon pika pike
  piglet pipit plover pony poodle porpoise possum prawn pronghorn ptarmigan puma quail quetzal ram ray redstart
  reindeer roadrunner rook rooster salmon sandpiper saola sardine scallop seagull serval shark sheep shrew
  shrimp shrike siskin skink skunk skylark snail snipe spaniel springbok sprat stingray stoat sturgeon sunbird
  swan swift swordfish tamarin tapir tarsier teal tenrec tern terrapin terrier thrush topi treefrog trout tuna
  turkey urchin vicuna viper vole vulture wallaby warbler warthog waxwing whippet wildcat wildebeest wolverine
  wren yak
`.trim().split(/\s+/);

const join = (adjective: string, animal: string, number: number) => `pasture_${adjective}_${animal}_${String(number).padStart(3, "0")}`;

/** A random name for person number `index` in a run. */
export function generateUsername(index: number): string {
  return join(pick(ADJECTIVES), pick(ANIMALS), index + 1);
}

/** The name someone with this ID has on every run. */
export function lastingUsername(distinctId: string): string {
  const choose = (part: string, options: number) => Math.floor(hashUnit(`${part}:${distinctId}`) * options);
  return join(ADJECTIVES[choose("adjective", ADJECTIVES.length)], ANIMALS[choose("animal", ANIMALS.length)], choose("number", 999) + 1);
}
