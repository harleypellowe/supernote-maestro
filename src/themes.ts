export interface Theme {
  name: string;
  words: string[];
}

const theme = (name: string, words: string): Theme => ({
  name,
  words: [...new Set(words.split(' '))],
});

/** Words to start a song with. All of them are in the rhyming dictionary. */
export const THEMES: Theme[] = [
  theme(
    'New love',
    'spark blush flutter butterflies honey sunrise magnet gravity trembling fingertips whisper glance ' +
      'smile dizzy falling electric sweet tender moonlight dancing heartbeat breathless lucky glow ' +
      'shiver kiss spell dreaming begin closer bloom wonder stars fever sugar melt skin summer ' +
      'nervous champagne velvet hello reckless forever',
  ),
  theme(
    'Lost love',
    'ghost ache empty echo goodbye letters ashes photograph fading embers pillow silence ring ' +
      'yesterday regret hollow tears shadow winter rust closing door stranger broken scar drown ' +
      'cold memory unravel haunted leaving suitcase perfume anymore shatter wither faded rain ' +
      'alone remember mercy ruin splinter forget',
  ),
  theme(
    'Lasting love',
    'home anchor shelter vow promise together evergreen harbor gold hands wrinkles porch always ' +
      'steady roots growing old faithful gentle patience garden lantern years beside hearth weather ' +
      'compass warm belong quiet coffee morning laughter strong keeper cradle devotion true ' +
      'lifetime grateful',
  ),
  theme(
    'Longing',
    'distance horizon waiting window telephone miles tonight ocean wish reach yearn hunger moon ' +
      'railway letter postcard someday candle almost touch far between restless hours midnight ' +
      'dream calling lonely tide craving signal static unspoken closer slipping velvet hush ' +
      'imagine without return',
  ),
  theme(
    'Jealousy and betrayal',
    'liar knife secret poison venom snake mask alibi lipstick whisper green burn cheat stranger ' +
      'smoke mirror crooked bitter trust shattered stolen hidden rumor spite dagger suspicion ' +
      'thorn cruel innocent guilty deceive pretend double game trap envy bruise revenge promises',
  ),
  theme(
    'Rebelling against parents',
    'rules curfew slam door window sneaking engine loud midnight cigarettes tattoo scream amplifier ' +
      'basement leather cage chains runaway wild reckless lecture disappoint expectations grounded ' +
      'headphones stubborn fire youth liar escape freedom shout defy smash perfect misfit kingdom ' +
      'gasoline alive leave',
  ),
  theme(
    'Growing up',
    'bicycle sneakers scraped knees summer freckles classroom daydream crayons playground ' +
      'taller mirror diary yearbook innocence sixteen driveway mistakes becoming childhood ' +
      'lullaby shoes outgrow suburbs swing stairs photograph firefly birthday candles learning ' +
      'someday young mother father remember older goodbye backyard',
  ),
  theme(
    'Leaving home',
    'suitcase highway ticket station driveway wave mirror mother porch map boxes engine border ' +
      'horizon dust keys town goodbye railroad wings mailbox platform jacket pocket miles ' +
      'somewhere courage tears roots begin wander exit signs dawn landing unknown letter ' +
      'bound return',
  ),
  theme(
    'The open road',
    'highway headlights asphalt radio diner neon desert thunder gasoline wheels freedom horizon ' +
      'motel dust miles engine windows sunrise canyon compass drifter gravel freeway wander ' +
      'nowhere roadside truck nomad restless signs midnight prairie speed leather sunset map ' +
      'stranger exit coast rolling',
  ),
  theme(
    'Grief',
    'absence funeral lilies empty chair black stone silence prayer heaven ashes candle mourning ' +
      'shadow rain veil hush whisper gone angel weep cradle photograph numb hollow winter farewell ' +
      'grave anchor echo ache sorrow linger beyond goodbye memory carry sleep church forever',
  ),
  theme(
    'Hope',
    'sunrise ember seed dawn lantern rising wings horizon bloom lighthouse tomorrow breathe ' +
      'miracle mountain river bridge morning believe spring rainbow heal carry shine feather ' +
      'mercy gather song awake promise open window strength begin stars beacon faith brighter ' +
      'climbing grow hold',
  ),
  theme(
    'Starting over',
    'ashes phoenix blank page dawn shed skin clean slate bridge burn forward morning unwritten ' +
      'chapter mirror rebuild rise breath sober garden seed letting baptize river lighter door key ' +
      'spring scars stronger compass forgive undo sweep open turning shore alive first',
  ),
  theme(
    'Loneliness',
    'empty room echo clock window crowd silence static shadow pillow midnight stranger island ' +
      'hollow rain ghost invisible television ceiling cigarette single winter lamps quiet ' +
      'telephone walls lost drifting moon nobody whisper apart stillness cold bench solitary ' +
      'numb satellite forgotten unseen',
  ),
  theme(
    'Anger',
    'fire thunder fist rage boil venom storm shatter scream burn gasoline fuse explode teeth ' +
      'hammer lightning blood bitter slam war spit fury match inferno broken glass shout volcano ' +
      'steel cut blame poison roar strike enough tremble bullet wreck savage red',
  ),
  theme(
    'Fear and doubt',
    'shadow tremble whisper spiral storm edge quicksand mask shiver breathe drown ceiling maze ' +
      'falling monster pulse static cage echo midnight fragile stumble freeze haunted hesitate ' +
      'cliff creeping fog dread wolves hide mirror question heavy walls sinking racing paranoid ' +
      'lost unknown',
  ),
  theme(
    'Faith',
    'prayer altar mercy grace heaven halo candle kneel river thunder angel sinner holy choir ' +
      'gospel hallelujah salvation wonder silence temple steeple forgive spirit cross wander ' +
      'shepherd blessed ashes miracle soul confess devil wine bread stained glass believe doubt ' +
      'light redemption',
  ),
  theme(
    'Night in the city',
    'neon taxi skyline sirens rooftop subway lamps alley whiskey crowd saxophone rain ' +
      'pavement midnight bridge traffic smoke headlights downtown electric velvet shadows stranger ' +
      'corner heels bar glitter concrete window steam restless lipstick echo glass moon strangers ' +
      'sidewalk bass dancing dawn',
  ),
  theme(
    'Party',
    'dance neon glitter champagne bass speakers sweat midnight confetti floor lights beat sugar ' +
      'lipstick laughter tonight shimmer disco fever bottles rhythm wild friends sunrise heels ' +
      'louder spinning fireworks crowd jump alive thunder electric sparkle hips weekend forever ' +
      'shout body groove',
  ),
  theme(
    'Summer',
    'sunburn lemonade ocean barefoot salt sand freckles fireflies watermelon porch waves golden ' +
      'honey sunset radio bonfire guitar lazy river bicycle sunglasses lightning breeze ' +
      'tan swimming meadow cricket haze peaches hammock rooftop endless blue ' +
      'shore drift dusk young',
  ),
  theme(
    'Winter',
    'snow frost icicle ember chimney woolen silence bare branches candle breath scarf white ' +
      'midnight fireside silver shiver frozen blanket gray sleigh pine hush lantern ' +
      'glisten icy hearth crystal moon hibernate longest dark mittens window storm drift quiet ' +
      'solstice thaw',
  ),
  theme(
    'Nature',
    'river mountain willow thunder meadow moss canyon wolf raven wildflower cedar stone stream ' +
      'tide feather forest rain moonlight clay sparrow roots storm valley honey thorn prairie ' +
      'ocean lightning hawk fern dew starlight soil wind autumn leaves ember bloom creek dawn',
  ),
  theme(
    'Work and money',
    'factory hammer paycheck dust overtime rent sweat whistle callous hands boots diesel clock ' +
      'boss dollar coal union steel highway debt copper dawn weary back shovel penny landlord ' +
      'broke hungry dignity machine supper harvest field chain promise gold wages proud',
  ),
  theme(
    'Protest',
    'march banner streets voices power fist justice freedom bullets silence chains rise children ' +
      'borders walls fire truth liars throne tower crown bread hunger river blood drums echo ' +
      'brothers sisters thunder shout nation promise sirens dream stand revolution tomorrow ' +
      'together overcome',
  ),
  theme(
    'Friendship',
    'laughter shoulder bonfire secrets loyal porch sidewalk midnight jokes brothers sisters ' +
      'always steady shelter trouble couch coffee stories promise bridge lean rescue together ' +
      'guitar map crew telephone anchor honest matching scars photograph summer trust carry ' +
      'phone singing home forever',
  ),
  theme(
    'Dreams and fame',
    'spotlight stage neon stars crown velvet curtain applause diamond limousine mirror ' +
      'glitter ladder sky hunger gold rocket chase headlines camera autograph legend climb ' +
      'ticket microphone glory million lonely mask believe someday audition wings ' +
      'shine higher name broke bright',
  ),
  theme(
    'Addiction and recovery',
    'bottle needle spiral craving poison whiskey mirror tremble ashes chains numb shadow demon ' +
      'smoke hollow surrender sober mercy dawn climb breathe steps river sweat relapse escape ' +
      'ghost veins liar rescue heavy habit drown clean promise light tomorrow forgive hands home',
  ),
];
