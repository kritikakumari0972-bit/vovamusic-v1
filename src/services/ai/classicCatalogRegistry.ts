export function canonicalClassicTitleKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\(\[][^)\]]*[\)\]]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const CANONICAL_ORIGINAL_ARTISTS: Record<string, string[]> = {
  // 2000s / Modern classics
  'bol na halke halke': ['rahat fateh ali khan', 'mahalakshmi iyer', 'gulzar', 'jhoom barabar jhoom'],
  'zara zara': ['bombay jayashri', 'harris jayaraj', 'rehnaa hai terre dil mein'],
  'zara zara bahekta hai': ['bombay jayashri', 'harris jayaraj', 'rehnaa hai terre dil mein'],
  'gajban pani ne chali': ['vishvajeet choudhary', 'sapna choudhary'],
  'gulabi aankhen': ['mohammed rafi', 'r d burman', 'the train'],
  'ye jo halka halka suroor hai': ['nusrat fateh ali khan'],
  'tumhe dillagi': ['nusrat fateh ali khan'],
  'mere rashke qamar': ['nusrat fateh ali khan'],
  'afreen afreen': ['nusrat fateh ali khan', 'rahat fateh ali khan', 'momina mustehsan'],
  'lag ja gale': ['lata mangeshkar', 'madan mohan'],
  'lag ja gale se phir': ['lata mangeshkar', 'madan mohan'],
  'mere sapno ki rani': ['kishore kumar', 's d burman'],
  'o mere dil ke chain': ['kishore kumar', 'r d burman'],
  'chura liya hai tumne jo dil ko': ['asha bhosle', 'mohammed rafi', 'r d burman'],
  'pal pal dil ke paas': ['kishore kumar', 'kalyanji anandji'],
  'ek ajnabee haseena se': ['kishore kumar', 'r d burman'],
  'roop tera mastana': ['kishore kumar', 's d burman'],
  'pyar deewana hota hai': ['kishore kumar', 'r d burman'],
  'kora kagaz tha yeh man mera': ['kishore kumar', 'lata mangeshkar', 's d burman'],
  'baharo phool barsao': ['mohammed rafi', 'shankar jaikishan'],
  'likhe jo khat tujhe': ['mohammed rafi', 'shankar jaikishan'],
  'chaudvin ka chand ho': ['mohammed rafi', 'ravi'],
  'abhi na jao chhod kar': ['mohammed rafi', 'asha bhosle', 'jaidev'],
  'kya hua tera wada': ['mohammed rafi', 'sushma shrestha', 'r d burman'],
  'kisi ki muskurahaton pe ho nisar': ['mukesh', 'shankar jaikishan'],
  'jeena yahan marna yahan': ['mukesh', 'shankar jaikishan'],
  'kabhi kabhi mere dil mein': ['mukesh', 'lata mangeshkar', 'khayyam'],
  'hothon se chhu lo tum': ['jagjit singh'],
  'tum itna jo muskura rahe ho': ['jagjit singh'],
  'jhuki jhuki si nazar': ['jagjit singh'],
  'chitthi aayi hai': ['pankaj udhas'],
  'chandi jaisa rang hai tera': ['pankaj udhas'],
  'the sound of silence': ['simon & garfunkel', 'simon and garfunkel'],
  'sound of silence': ['simon & garfunkel', 'simon and garfunkel'],
  'the spectre': ['alan walker'],
  'spectre': ['alan walker'],
  'attention': ['charlie puth'],
  'bad boy': ['tungevaag', 'raaban', 'luana kiara'],
  'badboy': ['tungevaag', 'raaban', 'luana kiara'],
  'dynasty': ['miia'],
  'dilruba': ['kailash kher', 'zeest'],
  'shape of you': ['ed sheeran'],
  'blinding lights': ['the weeknd'],
  'counting stars': ['onerepublic'],
  'starboy': ['the weeknd', 'daft punk'],
  'levitating': ['dua lipa'],
  'as it was': ['harry styles'],
  'closer': ['the chainsmokers', 'halsey'],
  believer: ['imagine dragons'],
  satisfya: ['imran khan'],
  amplifier: ['imran khan'],
  bewafa: ['imran khan'],
  'no roots': ['alice merton'],
  'tum hi ho': ['arijit singh', 'mithoon'],
  'kesariya': ['arijit singh', 'pritam'],
  'channa mereya': ['arijit singh', 'pritam'],
  'agar tum saath ho': ['alka yagnik', 'arijit singh', 'a r rahman'],
  'chaiyya chaiyya': ['sukhwinder singh', 'sapna awasthi', 'a r rahman'],
  'kun faya kun': ['a r rahman', 'javed ali', 'mohit chauhan'],
  'tum se hi': ['mohit chauhan', 'pritam'],
  'kal ho naa ho': ['sonu nigam', 'shankar-ehsaan-loy'],
  'kal ho na ho': ['sonu nigam', 'shankar-ehsaan-loy'],
  'suraj hua maddham': ['sonu nigam', 'alka yagnik', 'jatin-lalit'],
  'bolein chudiyan': ['udit narayan', 'alka yagnik', 'kavita krishnamurthy', 'sonu nigam'],
  'tera hone laga hoon': ['atif aslam', 'alisha chinai', 'pritam'],
  'jeene laga hoon': ['atif aslam', 'shreya ghoshal'],
  'pehle bhi main': ['vishal mishra', 'raj shekhar'],
  'tere naam': ['udit narayan', 'alka yagnik', 'himesh reshammiya'],
  'kyon ki itna pyar': ['udit narayan', 'alka yagnik', 'himesh reshammiya'],
  'hanuman chalisa': ['hariharan', 'gulshan kumar', 'lalit sen'],
  'shree hanuman chalisa': ['hariharan', 'gulshan kumar', 'lalit sen'],
  'shri hanuman chalisa': ['hariharan', 'gulshan kumar', 'lalit sen'],
  'blue bird': ['ikimonogakari'],
  'gurenge': ['lisa'],
  'unravel': ['tk from ling tosite sigure', 'ling tosite sigure'],
  'see you again': ['wiz khalifa', 'charlie puth', 'tyler the creator'],
  'tu hai kahan': ['aur'],
  'heeriye': ['jasleen royal', 'arijit singh'],
  'lose yourself': ['eminem', '8 mile'],
  'mockingbird': ['eminem'],
  'night changes': ['one direction', 'four'],
  'the nights': ['avicii'],
  'saiyaara': ['mohit chauhan', 'sohail sen', 'ek tha tiger', 'faheem abdullah', 'tanishk bagchi', 'tarannum mallik'],
  'die with a smile': ['lady gaga', 'bruno mars'],
  'espresso': ['sabrina carpenter'],
  'apt': ['rose', 'bruno mars'],
  'faded': ['alan walker'],
  'tum se': ['varun jain', 'raghav chaitanya', 'sachin jigar', 'sachin-jigar'],
  'love dose': ['yo yo honey singh', 'honey singh', 'desi kalakaar'],
  'kalaastar': ['yo yo honey singh', 'honey singh'],
  'woh lamhe': ['atif aslam', 'mithoon', 'roopkumar rathod', 'roop kumar rathod', 'zeher'],
  'woh lamhe woh baatein': ['atif aslam', 'mithoon', 'roopkumar rathod', 'roop kumar rathod', 'zeher'],
  'kahani suno': ['kaifi khalil'],
  'kahani suno 2 0': ['kaifi khalil'],
  'pehli nazar mein': ['atif aslam', 'pritam', 'race'],
  'tu jaane na': ['atif aslam', 'pritam', 'ajab prem ki ghazab kahani'],
  'apna bana le': ['arijit singh', 'sachin jigar', 'sachin-jigar', 'bhediya'],
  'raataan lambiyan': ['jubin nautiyal', 'asees kaur', 'tanishk bagchi', 'shershaah'],
  'chaleya': ['arijit singh', 'shilpa rao', 'anirudh'],
  'sapphire': ['ed sheeran', 'arijit singh'],
  'ajeeb dastan hai yeh': ['lata mangeshkar', 'shankar jaikishan', 'dil apna aur preet parai'],
  'shayad': ['arijit singh', 'pritam'],
  'gerua': ['arijit singh', 'antara mitra', 'pritam'],
  'phir bhi tumko chaahunga': ['arijit singh', 'shashaa tirupati', 'mithoon'],
  'phir bhi tumko chahunga': ['arijit singh', 'shashaa tirupati', 'mithoon'],

  // Iconic 1990s Bollywood
  'tip tip barsa paani': ['udit narayan', 'alka yagnik', 'viju shah', 'mohra'],
  'tu cheez badi hai mast mast': ['udit narayan', 'kavita krishnamurthy', 'viju shah', 'mohra'],
  'tu cheez badi hai mast': ['udit narayan', 'kavita krishnamurthy', 'viju shah', 'mohra'],
  'pehla nasha': ['udit narayan', 'sadhana sargam', 'jatin-lalit', 'jo jeeta wohi sikandar'],
  'tujhe dekha to': ['kumar sanu', 'lata mangeshkar', 'jatin-lalit', 'dilwale dulhania le jayenge'],
  'tujhe dekha to ye jaana sanam': ['kumar sanu', 'lata mangeshkar', 'jatin-lalit'],
  'mehndi laga ke rakhna': ['lata mangeshkar', 'udit narayan', 'jatin-lalit'],
  'ho gaya hai tujhko to pyar sajna': ['lata mangeshkar', 'udit narayan', 'jatin-lalit'],
  'ruk ja o dil deewane': ['udit narayan', 'jatin-lalit'],
  'mere khwabon mein': ['lata mangeshkar', 'jatin-lalit'],
  'dilbar': ['alka yagnik', 'nadeem-shravan', 'sirf tum'],
  'dilbar dilbar': ['alka yagnik', 'nadeem-shravan', 'sirf tum'],
  'aankh marey': ['kumar sanu', 'kavita krishnamurthy', 'viju shah', 'tere mere sapne'],
  'humma humma': ['a r rahman', 'remo fernandes', 'swarnalatha', 'bombay'],
  'the humma song': ['a r rahman', 'remo fernandes', 'swarnalatha'],
  'tu hi re': ['hariharan', 'kavita krishnamurthy', 'a r rahman', 'bombay'],
  'kehna hi kya': ['k s chithra', 'a r rahman', 'bombay'],
  'roja jaaneman': ['s p balasubrahmanyam', 'hariharan', 'a r rahman', 'roja'],
  'dil hai chhota sa': ['minmini', 'a r rahman', 'roja'],
  'urvashi urvashi': ['a r rahman', 'shankar mahadevan', 'prabhu deva'],
  'muqabla': ['mano', 'swarnalatha', 'a r rahman'],
  'jiya jale': ['lata mangeshkar', 'm g sreekumar', 'a r rahman', 'dil se'],
  'dil se re': ['a r rahman', 'anuradha sriram', 'anupama'],
  'taal se taal': ['alka yagnik', 'udit narayan', 'a r rahman', 'taal'],
  'ramta jogi': ['sukhwinder singh', 'alka yagnik', 'a r rahman', 'taal'],
  'nahin samne tu': ['hariharan', 'sukhwinder singh', 'a r rahman', 'taal'],
  'ek ladki ko dekha to': ['kumar sanu', 'r d burman', '1942 a love story'],
  'kuchh na kaho': ['kumar sanu', 'lata mangeshkar', 'r d burman'],
  'rim jhim rim jhim': ['kumar sanu', 'kavita krishnamurthy', 'r d burman'],
  'dheere dheere se meri zindagi': ['kumar sanu', 'anuradha paudwal', 'nadeem-shravan', 'aashiqui'],
  'nazar ke saamne': ['kumar sanu', 'anuradha paudwal', 'nadeem-shravan', 'aashiqui'],
  'tu meri zindagi hai': ['kumar sanu', 'anuradha paudwal', 'nadeem-shravan', 'aashiqui'],
  'main duniya bhula doonga': ['kumar sanu', 'anuradha paudwal', 'nadeem-shravan', 'aashiqui'],
  'bas ek sanam chahiye': ['kumar sanu', 'anuradha paudwal', 'nadeem-shravan', 'aashiqui'],
  'mera dil bhi kitna pagal hai': ['kumar sanu', 'alka yagnik', 'nadeem-shravan', 'saajan'],
  'bahut pyar karte hain': ['anuradha paudwal', 's p balasubrahmanyam', 'nadeem-shravan', 'saajan'],
  'dekha hai pehli baar': ['alka yagnik', 's p balasubrahmanyam', 'nadeem-shravan', 'saajan'],
  'jeeta tha jiske liye': ['kumar sanu', 'alka yagnik', 'nadeem-shravan', 'dilwale'],
  'kitna haseen chehra': ['kumar sanu', 'nadeem-shravan', 'dilwale'],
  'sochna kya jo bhi hoga': ['kumar sanu', 'asha bhosle'],
  'pardesi pardesi': ['udit narayan', 'alka yagnik', 'sapna awasthi', 'nadeem-shravan', 'raja hindustani'],
  'aaye ho meri zindagi mein': ['udit narayan', 'alka yagnik', 'nadeem-shravan', 'raja hindustani'],
  'kitna pyara tujhe rab ne banaya': ['udit narayan', 'alka yagnik', 'nadeem-shravan'],
  'do dil mil rahe hain': ['kumar sanu', 'nadeem-shravan', 'pardes'],
  'meri mehbooba': ['kumar sanu', 'alka yagnik', 'nadeem-shravan', 'pardes'],
  'yeh dil deewana': ['sonu nigam', 'nadeem-shravan', 'pardes'],
  'chura ke dil mera': ['kumar sanu', 'alka yagnik', 'anu malik', 'main khiladi tu anari'],
  'baazigar o baazigar': ['kumar sanu', 'alka yagnik', 'anu malik', 'baazigar'],
  'ye kaali kaali aankhen': ['kumar sanu', 'anu malik', 'baazigar'],
  'ae mere humsafar': ['udit narayan', 'alka yagnik', 'anand-milind', 'qayamat se qayamat tak'],
  'papa kehte hain': ['udit narayan', 'anand-milind', 'qayamat se qayamat tak'],
  'gazab ka hai din': ['udit narayan', 'alka yagnik', 'anand-milind'],
  'saat samundar paar': ['sadhana sargam', 'viju shah', 'vishwatma'],
  'tum mile dil khile': ['kumar sanu', 'alka yagnik', 'm m kreem', 'criminal'],
  'tu mile dil khile': ['kumar sanu', 'alka yagnik', 'm m kreem', 'criminal'],
  'bahon ke darmiyan': ['hariharan', 'alka yagnik', 'jatin-lalit', 'khamoshi'],
  'aankhon ki gustakhiyan': ['kumar sanu', 'kavita krishnamurthy', 'ismail darbar'],
  'tadap tadap': ['kk', 'dominique cerejo', 'ismail darbar', 'hum dil de chuke sanam'],
  'hum dil de chuke sanam': ['kavita krishnamurthy', 'mohammed salamat', 'ismail darbar'],
  'chand chhupa badal mein': ['udit narayan', 'alka yagnik', 'ismail darbar'],
  'nimbooda': ['kavita krishnamurthy', 'karsan sagathia', 'ismail darbar'],
  'dil to pagal hai': ['lata mangeshkar', 'udit narayan', 'uttam singh'],
  'bholi si surat': ['lata mangeshkar', 'udit narayan', 'uttam singh'],
  'are re are': ['lata mangeshkar', 'udit narayan', 'uttam singh'],
  'kuch kuch hota hai': ['udit narayan', 'alka yagnik', 'jatin-lalit'],
  'ladki badi anjani hai': ['kumar sanu', 'alka yagnik', 'jatin-lalit'],
  'tujhe yaad na meri aayee': ['alka yagnik', 'udit narayan', 'manpreet akhtar', 'jatin-lalit'],
  'koi mil gaya': ['kavita krishnamurthy', 'alka yagnik', 'udit narayan', 'jatin-lalit'],
  'saajanji ghar aaye': ['kumar sanu', 'alka yagnik', 'kavita krishnamurthy', 'jatin-lalit'],
  'sandese aate hain': ['sonu nigam', 'roop kumar rathod', 'anu malik', 'border'],
  'ghar se nikalte hi': ['udit narayan', 'rajesh roshan', 'papa kehte hain'],
  'jaadu teri nazar': ['udit narayan', 'shiv-hari', 'darr'],
  'tu mere samne': ['lata mangeshkar', 'udit narayan', 'shiv-hari', 'darr'],
  'main koi aisa geet gaoon': ['abhijeet', 'alka yagnik', 'jatin-lalit', 'yes boss'],
  'chand taare': ['abhijeet', 'jatin-lalit', 'yes boss'],
  'suno na suno na': ['abhijeet', 'jatin-lalit', 'chalte chalte'],
  'tauba tumhare yeh ishare': ['abhijeet', 'alka yagnik', 'jatin-lalit'],
  'ek pal ka jeena': ['lucky ali', 'rajesh roshan', 'kaho naa pyaar hai'],
  'kaho naa pyaar hai': ['udit narayan', 'alka yagnik', 'rajesh roshan'],
  'na tum jaano na hum': ['lucky ali', 'ramya', 'rajesh roshan'],
  'o sanam': ['lucky ali'],
  'o o jaane jaana': ['kamaal khan', 'jatin-lalit'],
  'tan tana tan tan tan tara': ['abhijeet', 'poornima', 'anu malik', 'judwaa'],
  'chalti hai kya 9 se 12': ['abhijeet', 'poornima', 'anu malik'],
  'ole ole': ['abhijeet', 'dilip sen', 'yeh dillagi'],
  'chehra kya dekhte ho': ['kumar sanu', 'asha bhosle', 'nadeem-shravan'],
  'sochenge tumhe pyaar': ['kumar sanu', 'nadeem-shravan', 'deewana'],
  'teri ummeed tera intezar': ['kumar sanu', 'sadhana sargam', 'nadeem-shravan'],
  'aisi deewangi': ['vinod rathod', 'alka yagnik', 'nadeem-shravan', 'deewana'],
  'choli ke peeche kya hai': ['alka yagnik', 'ila arun', 'laxmikant-pyarelal'],
  'dhak dhak karne laga': ['anuradha paudwal', 'udit narayan', 'anand-milind'],
  'ek do teen': ['alka yagnik', 'laxmikant-pyarelal', 'tezaab'],
  'jumma chumma de de': ['sudesh bhosle', 'kavita krishnamurthy', 'laxmikant-pyarelal'],
  'didi tera devar deewana': ['lata mangeshkar', 's p balasubrahmanyam', 'raamlaxman'],
  'pehla pehla pyar': ['s p balasubrahmanyam', 'raamlaxman'],
  'kabootar ja ja ja': ['lata mangeshkar', 's p balasubrahmanyam', 'raamlaxman'],
  'aate jaate hanste gaate': ['lata mangeshkar', 's p balasubrahmanyam', 'raamlaxman'],
  'mere rang mein rangne wali': ['s p balasubrahmanyam', 'raamlaxman'],
  'tu tu hai wahi': ['asha bhosle', 'kishore kumar', 'r d burman'],
  'dil cheez kya hai': ['asha bhosle', 'khayyam'],
  'in aankhon ki masti': ['asha bhosle', 'khayyam'],
  'neele neele ambar par': ['kishore kumar', 'kalyanji-anandji'],
  'hawa hawai': ['kavita krishnamurthy', 'laxmikant-pyarelal'],
  'kate nahin kat te': ['kishore kumar', 'alisha chinai', 'laxmikant-pyarelal'],
  'bolo ta ra ra': ['daler mehndi'],
  'tunak tunak tun': ['daler mehndi'],
  'yaad piya ki aane lagi': ['falguni pathak'],
  'chudi jo khanki haathon mein': ['falguni pathak'],
  'maine payal hai chhankai': ['falguni pathak'],
  'maeri': ['euphoria', 'palash sen'],
  'dooba dooba': ['silk route', 'mohit chauhan'],
  'gali mein aaj chaand nikla': ['alka yagnik', 'm m kreem', 'zakhm'],
  'chitthi na koi sandesh': ['jagjit singh', 'dushman'],

  // Iconic 1980s / 1990s English & Global Hits
  'i want it that way': ['backstreet boys'],
  'everybody backstreet s back': ['backstreet boys'],
  'as long as you love me': ['backstreet boys'],
  'quit playing games': ['backstreet boys'],
  'shape of my heart': ['backstreet boys', 'sting'],
  'bye bye bye': ['nsync', '*nsync'],
  'tear in up my heart': ['nsync', '*nsync'],
  'tearin up my heart': ['nsync', '*nsync'],
  'wannabe': ['spice girls'],
  'no scrubs': ['tlc'],
  'waterfalls': ['tlc'],
  'no diggity': ['blackstreet', 'dr dre', 'queen pen'],
  'torn': ['natalie imbruglia'],
  'i will always love you': ['whitney houston'],
  'i wanna dance with somebody': ['whitney houston'],
  'my heart will go on': ['celine dion'],
  'all by myself': ['celine dion', 'eric carmen'],
  'un break my heart': ['toni braxton'],
  'unbreak my heart': ['toni braxton'],
  'hero': ['mariah carey', 'enrique iglesias'],
  'fantasy': ['mariah carey'],
  'always be my baby': ['mariah carey'],
  'all i want for christmas is you': ['mariah carey'],
  'baby one more time': ['britney spears'],
  'hit me baby one more time': ['britney spears'],
  'oops i did it again': ['britney spears'],
  'smells like teen spirit': ['nirvana'],
  'come as you are': ['nirvana'],
  'lithium': ['nirvana'],
  'wonderwall': ['oasis'],
  'dont look back in anger': ['oasis'],
  'champagne supernova': ['oasis'],
  'creep': ['radiohead', 'tlc'],
  'karma police': ['radiohead'],
  'bitter sweet symphony': ['the verve'],
  'bittersweet symphony': ['the verve'],
  'zombie': ['the cranberries'],
  'linger': ['the cranberries'],
  'losing my religion': ['r e m', 'rem'],
  'everybody hurts': ['r e m', 'rem'],
  'nothing compares 2 u': ['sinead o connor', 'prince'],
  'black hole sun': ['soundgarden'],
  'alive': ['pearl jam'],
  'even flow': ['pearl jam'],
  'jeremy': ['pearl jam'],
  'iris': ['goo goo dolls', 'the goo goo dolls'],
  'truly madly deeply': ['savage garden'],
  'i knew i loved you': ['savage garden'],
  'what is love': ['haddaway'],
  'rhythm is a dancer': ['snap'],
  'the sign': ['ace of base'],
  'all that she wants': ['ace of base'],
  'barbie girl': ['aqua'],
  'blue da ba dee': ['eiffel 65'],
  'macarena': ['los del rio'],
  'gangsta s paradise': ['coolio', 'l v'],
  'gangstas paradise': ['coolio'],
  'california love': ['2pac', 'tupac', 'dr dre', 'roger troutman'],
  'changes': ['2pac', 'tupac'],
  'hypnotize': ['the notorious b i g', 'notorious big'],
  'juicy': ['the notorious b i g', 'notorious big'],
  'killing me softly with his song': ['fugees', 'roberta flack'],
  'summer of 69': ['bryan adams'],
  'everything i do i do it for you': ['bryan adams'],
  'heaven': ['bryan adams'],
  'careless whisper': ['george michael', 'wham'],
  'wake me up before you go go': ['wham'],
  'never gonna give you up': ['rick astley'],
  'take on me': ['a ha', 'a-ha'],
  'sweet child o mine': ['guns n roses'],
  'november rain': ['guns n roses'],
  'enter sandman': ['metallica'],
  'nothing else matters': ['metallica'],
  'basket case': ['green day'],
  'vogue': ['madonna'],
  'like a prayer': ['madonna'],
  'frozen': ['madonna'],
  'billie jean': ['michael jackson'],
  'beat it': ['michael jackson'],
  'smooth criminal': ['michael jackson'],
  'thriller': ['michael jackson'],
  'they dont care about us': ['michael jackson'],
  'believe': ['cher'],
  'smooth': ['santana', 'rob thomas'],
  'say my name': ['destinys child', 'destiny s child'],
  'genie in a bottle': ['christina aguilera'],
  'my name is': ['eminem'],
  'stan': ['eminem', 'dido'],
  'in the end': ['linkin park'],
  'numb': ['linkin park'],
  'californication': ['red hot chili peppers'],
  'under the bridge': ['red hot chili peppers'],
  'it must have been love': ['roxette'],
  'listen to your heart': ['roxette'],
  'every breath you take': ['the police'],
  'africa': ['toto'],
  'hotel california': ['eagles'],
  'bohemian rhapsody': ['queen'],
  'dont stop me now': ['queen'],
  'we will rock you': ['queen'],
  'dancing queen': ['abba'],
  'stayin alive': ['bee gees'],
  'ironic': ['alanis morissette'],
  'you oughta know': ['alanis morissette'],
  'enjoy the silence': ['depeche mode'],
  'creepin': ['metro boomin', 'the weeknd', '21 savage'],
};

export const CANONICAL_CLASSIC_TITLE_ALIASES: Record<string, string> = {
  // Hindi 90s / Retro hooks & common spelling variants
  'sa re ga ma': 'the sound of silence',
  'hello darkness my old friend': 'the sound of silence',
  'o mere dil k chain': 'o mere dil ke chain',
  'chura liya hai tumne': 'chura liya hai tumne jo dil ko',
  'chura liya': 'chura liya hai tumne jo dil ko',
  'mere sapnon ki rani': 'mere sapno ki rani',
  'mere sapnon ki rani kab aayege': 'mere sapno ki rani',
  'mere sapno ki rani kab aayegi': 'mere sapno ki rani',
  'mere sapno ki rani kab aayegi tu': 'mere sapno ki rani',
  'ajeeb dastaan hai yeh': 'ajeeb dastan hai yeh',
  'ajeeb dastan hai ye': 'ajeeb dastan hai yeh',
  'ajeeb dastaan hai ye': 'ajeeb dastan hai yeh',
  'ajib dastan hai yeh': 'ajeeb dastan hai yeh',
  'ajib dastaan hai yeh': 'ajeeb dastan hai yeh',
  'pahli nazar mein': 'pehli nazar mein',
  'phir bhi tumko chahunga': 'phir bhi tumko chaahunga',
  'shree hanuman chalisa': 'hanuman chalisa',
  'shri hanuman chalisa': 'hanuman chalisa',
  'tu hai kahaan': 'tu hai kahan',
  'woh lamhe woh baatein': 'woh lamhe',
  'kahani suno 2 0': 'kahani suno',
  'gulabi aankhe': 'gulabi aankhen',
  'gulabi aankhen jo teri dekhi': 'gulabi aankhen',
  'lag jaa gale': 'lag ja gale',
  'lag ja gale ke phir ye haseen raat ho na ho': 'lag ja gale',
  'ye jo halka halka suroor': 'ye jo halka halka suroor hai',
  'halka halka suroor': 'ye jo halka halka suroor hai',
  'yeh jo halka halka suroor hai': 'ye jo halka halka suroor hai',
  'zara zara bahekta hai': 'zara zara',
  'zara zara behekta hai': 'zara zara',
  'zara zara mehekta hai': 'zara zara',
  'zara zara bahekta': 'zara zara',
  'pani chali': 'gajban pani ne chali',
  'gajban pani': 'gajban pani ne chali',
  'pehle nasha': 'pehla nasha',
  'pehla nasha pehla khumar': 'pehla nasha',
  'tujhe dekha to ye jaana sanam': 'tujhe dekha to',
  'tujhe dekha to yeh jaana sanam': 'tujhe dekha to',
  'ek ladki ko dekha': 'ek ladki ko dekha to',
  'ek ladki ko dekha to aisa laga': 'ek ladki ko dekha to',
  'tu cheez badi hai mast': 'tu cheez badi hai mast mast',
  'cheez badi hai mast mast': 'tu cheez badi hai mast mast',
  'tip tip barsa pani': 'tip tip barsa paani',
  'tip tip barsha paani': 'tip tip barsa paani',
  'dilbar dilbar': 'dilbar',
  'sirf tum dilbar': 'dilbar',
  'aankh maare': 'aankh marey',
  'aankh mare': 'aankh marey',
  'humma': 'humma humma',
  'ek ho gaye hum aur tum': 'humma humma',
  'mera dil bhi kitna pagal': 'mera dil bhi kitna pagal hai',
  'dheere dheere se meri zindagi mein aana': 'dheere dheere se meri zindagi',
  'nazar ke samne jigar ke paas': 'nazar ke saamne',
  'tum mile dil khile': 'tu mile dil khile',
  'pardesi pardesi jana nahi': 'pardesi pardesi',
  'do dil mil rahe hai': 'do dil mil rahe hain',
  'do dil mil rahe hain magar chupke chupke': 'do dil mil rahe hain',
  'saat samundar paar main tere': 'saat samundar paar',
  'chura ke dil mera goriya chali': 'chura ke dil mera',
  'ye kali kali aankhen': 'ye kaali kaali aankhen',
  'yeh kaali kaali aankhen': 'ye kaali kaali aankhen',
  'ye kaali kaali aankhen': 'ye kaali kaali aankhen',
  'o jaane jaana': 'o o jaane jaana',
  'oh oh jaane jaana': 'o o jaane jaana',
  'tan tana tan': 'tan tana tan tan tan tara',
  'chalti hai kya nau se barah': 'chalti hai kya 9 se 12',
  'choli ke peeche': 'choli ke peeche kya hai',
  'didi tera dewar deewana': 'didi tera devar deewana',
  'main koi aisa geet gaon': 'main koi aisa geet gaoon',
  'tadap tadap ke is dil se': 'tadap tadap',
  'chal chaiyya chaiyya': 'chaiyya chaiyya',
  'sandese aate hai': 'sandese aate hain',
  'ae mere humsafar ek zara intezar': 'ae mere humsafar',
  'kaho na pyaar hai': 'kaho naa pyaar hai',
  'gali mein aaj chand nikla': 'gali mein aaj chaand nikla',

  // English 90s / Retro hooks & common spelling variants
  'hit me baby one more time': 'baby one more time',
  'tell me why aint nothing but a heartache': 'i want it that way',
  'tell me why ain t nothing but a heartache': 'i want it that way',
  'unbreak my heart': 'un break my heart',
  'say youll love me again': 'un break my heart',
  'and i will always love you': 'i will always love you',
  'near far wherever you are': 'my heart will go on',
  'im a barbie girl in the barbie world': 'barbie girl',
  'barbie girl in a barbie world': 'barbie girl',
  'what is love baby dont hurt me': 'what is love',
  'baby dont hurt me no more': 'what is love',
  'if you wanna be my lover': 'wannabe',
  'i dont want no scrub': 'no scrubs',
  'dont go chasing waterfalls': 'waterfalls',
  'with the lights out its less dangerous': 'smells like teen spirit',
  'here we are now entertain us': 'smells like teen spirit',
  'maybe youre gonna be the one that saves me': 'wonderwall',
  'and after all youre my wonderwall': 'wonderwall',
  'in your head in your head zombie': 'zombie',
  'nothing compares to you': 'nothing compares 2 u',
  'been spending most our lives living in a gangstas paradise': 'gangstas paradise',
  'california knows how to party': 'california love',
  'bittersweet symphony': 'bitter sweet symphony',
  'im all out of faith': 'torn',
  'youre all i need to be with forever more': 'truly madly deeply',
  'never gonna give you up never gonna let you down': 'never gonna give you up',
  'im never gonna dance again guilty feet have got no rhythm': 'careless whisper',
  'mama just killed a man': 'bohemian rhapsody',
  'is this the real life is this just fantasy': 'bohemian rhapsody',
};

export const REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE =
  /\b(?:sanam|sanam\s*\(band\)|jalraj|t[\s-]*series\s+acoustics|the\s+unwind\s+mix|covers?\s+at\s+work|(?:bollywood|classic|retro|old)\s+revisited|revisited\s+vol|dil\s+vil\s+pyar\s+vyar|shirley\s+setia|siddharth\s+slathia|shilpa\s+anand|neha\s+kakkar|tony\s+kakkar|tanishk\s+bagchi|badshah|dhvani\s+bhanushali|tulsi\s+kumar|jubin\s+nautiyal|armaan\s+malik|steven\s+williams|recreated|simmba|satyameva\s+jayate|sooryavanshi|street\s+dancer|ok\s+jaanu|baaghi\s*2|baaghi\s*3|hungama\s*2|marjaavaan|kabir\s+singh|badrinath\s+ki\s+dulhania|raabta|kaabil|machine|tamma\s+tamma\s+again|reloaded|reprise)\b/i;

export const ERA_CLASSIC_ARTISTS_RE =
  /\b(?:lata\s+mangeshkar|kishore\s+kumar|mohammed\s+rafi|asha\s+bhosle|mukesh|manna\s+dey|talat\s+mahmood|geeta\s+dutt|hemanth?\s+kumar|r\s*\.?\s*d\s*\.?\s*burman|s\s*\.?\s*d\s*\.?\s*burman|madan\s+mohan|shankar[\s-]+jaikishan|laxmikant[\s-]+pyarelal|kalyanji[\s-]+anandji|bappi\s+lahiri|rajesh\s+roshan|kumar\s+sanu|udit\s+narayan|alka\s+yagnik|kavita\s+krishnamurthy|abhijeet|sadhana\s+sargam|anuradha\s+paudwal|vinod\s+rathod|amit\s+kumar|s\s*\.?\s*p\s*\.?\s*balasubrahmanyam|k\s*\.?\s*s\s*\.?\s*chithra|chitra|hariharan|sukhwinder\s+singh|pankaj\s+udhas|jagjit\s+singh|chitra\s+singh|nusrat\s+fateh\s+ali\s+khan|ghulam\s+ali|mehdi\s+hassan|nadeem[\s-]+shravan|jatin[\s-]+lalit|anand[\s-]+milind|anu\s+malik|viju\s+shah|uttam\s+singh|a\s*\.?\s*r\s*\.?\s*rahman|ilaiyaraaja|ismail\s+darbar|lucky\s+ali|daler\s+mehndi|falguni\s+pathak|alisha\s+chinai|shaan|k\s*\.?\s*k\s*\.?|kk|sonu\s+nigam|roop\s+kumar\s+rathod|euphoria|silk\s+route|colonial\s+cousins|bally\s+sagoo|bombay\s+jayashri|raamlaxman|simon\s*&\s*garfunkel|backstreet\s+boys|\*nsync|nsync|spice\s+girls|tlc|blackstreet|natalie\s+imbruglia|whitney\s+houston|celine\s+dion|toni\s+braxton|mariah\s+carey|britney\s+spears|nirvana|oasis|radiohead|the\s+verve|the\s+cranberries|r\s*\.?\s*e\s*\.?\s*m\s*\.?|sinead\s+o\s*connor|soundgarden|pearl\s+jam|goo\s+goo\s+dolls|savage\s+garden|haddaway|snap!?|ace\s+of\s+base|aqua|eiffel\s+65|coolio|2pac|tupac|notorious\s+b\.?i\.?g\.?|dr\s*\.?\s*dre|snoop\s+dogg|fugees|bryan\s+adams|george\s+michael|wham!?|rick\s+astley|a-?ha|guns\s+n\s*roses|metallica|green\s+day|madonna|michael\s+jackson|cher|santana|destiny'?s?\s+child|christina\s+aguilera|red\s+hot\s+chili\s+peppers|roxette|the\s+police|toto|eagles|queen|abba|bee\s+gees|alanis\s+morissette|depeche\s+mode|enrique\s+iglesias|miia|tungevaag|simon\s+and\s+garfunkel)\b/i;

export const CANONICAL_CLASSIC_ORIGINALS: Record<string, string[]> = {
  'o mere dil ke chain': ['kishore kumar', 'r d burman', 'mere jeevan saathi'],
  'mere sapno ki rani': ['kishore kumar', 's d burman', 'aradhana'],
  'ajeeb dastan hai yeh': ['lata mangeshkar', 'shankar jaikishan', 'dil apna aur preet parai'],
  'chura liya hai tumne jo dil ko': ['asha bhosle', 'mohammed rafi', 'r d burman', 'yaadon ki baaraat'],
  'gulabi aankhen': ['mohammed rafi', 'r d burman', 'the train'],
  'lag ja gale': ['lata mangeshkar', 'madan mohan', 'woh kaun thi'],
  'pal pal dil ke paas': ['kishore kumar', 'kalyanji anandji', 'blackmail'],
  'ek ajnabee haseena se': ['kishore kumar', 'r d burman', 'ajnabee'],
  'ye jo halka halka suroor hai': ['nusrat fateh ali khan'],
  'mere rashke qamar': ['nusrat fateh ali khan'],
  'tumhe dillagi': ['nusrat fateh ali khan'],
  'afreen afreen': ['nusrat fateh ali khan', 'rahat fateh ali khan'],
  'hothon se chhu lo tum': ['jagjit singh', 'prem geet'],
  'the sound of silence': ['simon & garfunkel', 'simon and garfunkel'],
  'zara zara': ['bombay jayashri', 'harris jayaraj', 'rehnaa hai terre dil mein'],
  'zara zara bahekta hai': ['bombay jayashri', 'harris jayaraj', 'rehnaa hai terre dil mein'],
  'baharo phool barsao': ['mohammed rafi', 'shankar jaikishan', 'suraj'],
  'likhe jo khat tujhe': ['mohammed rafi', 'shankar jaikishan', 'kanyadaan'],
  'kya hua tera wada': ['mohammed rafi', 'r d burman', 'hum kisise kum naheen'],
  'tip tip barsa paani': ['udit narayan', 'alka yagnik', 'viju shah', 'mohra'],
  'tu cheez badi hai mast mast': ['udit narayan', 'kavita krishnamurthy', 'viju shah', 'mohra'],
  'tu cheez badi hai mast': ['udit narayan', 'kavita krishnamurthy', 'viju shah', 'mohra'],
  'dilbar': ['alka yagnik', 'nadeem-shravan', 'sirf tum'],
  'aankh marey': ['kumar sanu', 'kavita krishnamurthy', 'viju shah', 'tere mere sapne'],
  'humma humma': ['a r rahman', 'remo fernandes', 'swarnalatha', 'bombay'],
  'the humma song': ['a r rahman', 'remo fernandes', 'swarnalatha', 'bombay'],
  'muqabla': ['mano', 'swarnalatha', 'a r rahman', 'humse hai muqabala'],
  'urvashi urvashi': ['a r rahman', 'shankar mahadevan'],
  'saaki saaki': ['sukhwinder singh', 'sunidhi chauhan', 'vishal-shekhar', 'musafir'],
  'o saki saki': ['sukhwinder singh', 'sunidhi chauhan', 'musafir'],
  'ek ladki ko dekha to': ['kumar sanu', 'r d burman', '1942 a love story'],
  'dheere dheere se meri zindagi': ['kumar sanu', 'anuradha paudwal', 'nadeem-shravan', 'aashiqui'],
  'tamma tamma loge': ['bappi lahiri', 'anuradha paudwal', 'thaanedaar'],
  'tamma tamma': ['bappi lahiri', 'anuradha paudwal', 'thaanedaar'],
  'har kisi ko nahin milta': ['manhar udhas', 'sadhana sargam', 'kalyanji-anandji', 'jaanbaaz'],
  'laila o laila': ['kanchan', 'amit kumar', 'kalyanji-anandji', 'qurbani'],
  'laila main laila': ['kanchan', 'amit kumar', 'qurbani'],
  'hawa hawai': ['kavita krishnamurthy', 'laxmikant-pyarelal', 'mr india'],
  'choli ke peeche kya hai': ['alka yagnik', 'ila arun', 'laxmikant-pyarelal', 'khalnayak'],
  'tan tana tan tan tan tara': ['abhijeet', 'poornima', 'anu malik', 'judwaa'],
  'chalti hai kya 9 se 12': ['abhijeet', 'poornima', 'anu malik', 'judwaa'],
  'ole ole': ['abhijeet', 'yeh dillagi'],
  'tu mile dil khile': ['kumar sanu', 'alka yagnik', 'm m kreem', 'criminal'],
  'tum mile dil khile': ['kumar sanu', 'alka yagnik', 'm m kreem', 'criminal'],
  'yaad piya ki aane lagi': ['falguni pathak'],
  'pehla nasha': ['udit narayan', 'sadhana sargam', 'jatin-lalit', 'jo jeeta wohi sikandar'],
  'tujhe dekha to': ['kumar sanu', 'lata mangeshkar', 'jatin-lalit', 'dilwale dulhania le jayenge'],
  'saat samundar paar': ['sadhana sargam', 'viju shah', 'vishwatma'],
  'chura ke dil mera': ['kumar sanu', 'alka yagnik', 'anu malik', 'main khiladi tu anari'],
  'careless whisper': ['george michael', 'wham'],
  'what is love': ['haddaway'],
  'never gonna give you up': ['rick astley'],
  'i will always love you': ['whitney houston'],
};

export const CANONICAL_ORIGINAL_SEARCH_HINTS: Record<string, string> = {
  'o mere dil ke chain': 'o mere dil ke chain kishore kumar',
  'mere sapno ki rani': 'mere sapno ki rani kishore kumar',
  'chura liya hai tumne jo dil ko': 'chura liya hai tumne jo dil ko asha bhosle rafi',
  'gulabi aankhen': 'gulabi aankhen mohammed rafi',
  'lag ja gale': 'lag ja gale lata mangeshkar',
  'zara zara': 'zara zara bombay jayashri',
  'zara zara bahekta hai': 'zara zara bombay jayashri rehnaa hai terre dil mein',
  'gajban pani ne chali': 'gajban pani ne chali vishvajeet choudhary',
  'ye jo halka halka suroor hai': 'ye jo halka halka suroor hai nusrat fateh ali khan',
  'the sound of silence': 'the sound of silence simon and garfunkel',
  'the spectre': 'alan walker the spectre',
  'bad boy': 'tungevaag raaban bad boy',
  'dynasty': 'miia dynasty',
  'tip tip barsa paani': 'tip tip barsa paani udit narayan alka yagnik mohra',
  'tu cheez badi hai mast mast': 'tu cheez badi hai mast mast mohra udit narayan',
  'dilbar': 'dilbar sirf tum alka yagnik',
  'aankh marey': 'aankh marey kumar sanu kavita krishnamurthy tere mere sapne',
  'humma humma': 'humma humma a r rahman bombay',
  'pehla nasha': 'pehla nasha udit narayan sadhana sargam',
  'tujhe dekha to': 'tujhe dekha to kumar sanu lata mangeshkar ddlj',
  'ek ladki ko dekha to': 'ek ladki ko dekha to kumar sanu 1942 a love story',
  'dheere dheere se meri zindagi': 'dheere dheere se meri zindagi kumar sanu aashiqui',
  'mera dil bhi kitna pagal hai': 'mera dil bhi kitna pagal hai kumar sanu alka yagnik saajan',
  'do dil mil rahe hain': 'do dil mil rahe hain kumar sanu pardes',
  'pardesi pardesi': 'pardesi pardesi udit narayan alka yagnik raja hindustani',
  'chaiyya chaiyya': 'chaiyya chaiyya sukhwinder singh a r rahman dil se',
  'tu hi re': 'tu hi re hariharan a r rahman bombay',
  'kehna hi kya': 'kehna hi kya chithra a r rahman bombay',
  'saat samundar paar': 'saat samundar paar sadhana sargam vishwatma',
  'chura ke dil mera': 'chura ke dil mera kumar sanu alka yagnik',
  'ye kaali kaali aankhen': 'ye kaali kaali aankhen kumar sanu baazigar',
  'baazigar o baazigar': 'baazigar o baazigar kumar sanu alka yagnik',
  'bahon ke darmiyan': 'bahon ke darmiyan hariharan alka yagnik khamoshi',
  'tadap tadap': 'tadap tadap kk hum dil de chuke sanam',
  'main koi aisa geet gaoon': 'main koi aisa geet gaoon abhijeet yes boss',
  'ole ole': 'ole ole abhijeet yeh dillagi',
  'o o jaane jaana': 'o o jaane jaana kamaal khan',
  'tu mile dil khile': 'tu mile dil khile kumar sanu alka yagnik criminal',
  'yaad piya ki aane lagi': 'yaad piya ki aane lagi falguni pathak',
  'tan tana tan tan tan tara': 'tan tana tan abhijeet judwaa',
  'sandese aate hain': 'sandese aate hain sonu nigam border',
  'i want it that way': 'backstreet boys i want it that way',
  'baby one more time': 'britney spears baby one more time',
  'wannabe': 'spice girls wannabe',
  'no scrubs': 'tlc no scrubs',
  'smells like teen spirit': 'nirvana smells like teen spirit',
  'wonderwall': 'oasis wonderwall',
  'zombie': 'the cranberries zombie',
  'bitter sweet symphony': 'the verve bitter sweet symphony',
  'i will always love you': 'whitney houston i will always love you',
  'my heart will go on': 'celine dion my heart will go on',
  'un break my heart': 'toni braxton un break my heart',
  'torn': 'natalie imbruglia torn',
  'what is love': 'haddaway what is love',
  'gangstas paradise': 'coolio gangstas paradise',
  'california love': '2pac dr dre california love',
  'careless whisper': 'george michael careless whisper',
  'never gonna give you up': 'rick astley never gonna give you up',
  'hanuman chalisa': 'shree hanuman chalisa hariharan gulshan kumar',
  'tu hai kahan': 'tu hai kahan aur',
  'heeriye': 'heeriye jasleen royal arijit singh',
  'pehli nazar mein': 'pehli nazar mein atif aslam pritam race',
  'tu jaane na': 'tu jaane na atif aslam pritam',
  'gurenge': 'gurenge lisa',
  'blue bird': 'blue bird ikimonogakari',
  'unravel': 'unravel tk from ling tosite sigure',
  'see you again': 'see you again wiz khalifa charlie puth',
  'lose yourself': 'lose yourself eminem 8 mile',
  'mockingbird': 'mockingbird eminem',
  'night changes': 'night changes one direction',
  'the nights': 'the nights avicii',
  'saiyaara': 'saiyaara mohit chauhan ek tha tiger',
  'love dose': 'love dose yo yo honey singh desi kalakaar',
  'tum se': 'tum se sachin jigar varun jain',
  'woh lamhe': 'woh lamhe woh baatein atif aslam zeher',
  'kahani suno': 'kahani suno 2.0 kaifi khalil',
  'ajeeb dastan hai yeh': 'ajeeb dastan hai yeh lata mangeshkar',
  'pal pal dil ke paas': 'pal pal dil ke paas kishore kumar blackmail',
  'die with a smile': 'die with a smile lady gaga bruno mars',
  'espresso': 'espresso sabrina carpenter',
  'apt': 'apt rose bruno mars',
  'faded': 'faded alan walker',
  'apna bana le': 'apna bana le arijit singh bhediya',
  'raataan lambiyan': 'raataan lambiyan jubin nautiyal shershaah',
  'chaleya': 'chaleya arijit singh jawan',
  'sapphire': 'sapphire ed sheeran',
  'kalaastar': 'kalaastar yo yo honey singh',
};

function normalizeArtistAlbumHay(artist: string, album = ''): string {
  return `${artist || ''} ${album || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveCanonicalClassicTitleKey(title: string): string {
  const rawKey = canonicalClassicTitleKey(title);
  if (!rawKey) return '';
  return CANONICAL_CLASSIC_TITLE_ALIASES[rawKey] || rawKey;
}

export function isCanonicalClassicTitle(title: string): boolean {
  const key = canonicalClassicTitleKey(title);
  const resolved = CANONICAL_CLASSIC_TITLE_ALIASES[key] || key;
  if (!key) return false;
  if (CANONICAL_CLASSIC_ORIGINALS[key] || CANONICAL_CLASSIC_ORIGINALS[resolved]) return true;
  return Object.keys(CANONICAL_CLASSIC_ORIGINALS).some(
    (songKey) => songKey.length >= 10 && songKey.includes(' ') && (key.startsWith(`${songKey} `) || resolved.startsWith(`${songKey} `))
  );
}

function findBestCanonicalKey(
  table: Record<string, string[]>,
  rawKey: string,
  resolvedKey: string
): string | null {
  if (table[rawKey]) return rawKey;
  if (table[resolvedKey]) return resolvedKey;
  // Only allow safe prefix matching for longer multi-word keys so short titles like "tum se" never hijack "tum se hi"
  let bestKey: string | null = null;
  for (const songKey of Object.keys(table)) {
    if (songKey.length < 10 || !songKey.includes(' ')) continue;
    if (rawKey.startsWith(`${songKey} `) || resolvedKey.startsWith(`${songKey} `)) {
      if (!bestKey || songKey.length > bestKey.length) {
        bestKey = songKey;
      }
    }
  }
  return bestKey;
}

function stripFromTagFromAlbum(album = ''): string {
  const raw = String(album || '').trim();
  if (/\b(?:vol(?:ume)?\.?\s*\d+|suhane\s+pal|music\s+world|an\s+era\s+in\s+an\s+evening|greatest\s+hits|best\s+of|romantic\s+vol)\b/i.test(raw)) {
    return '';
  }
  return raw
    .replace(/[\(\[]\s*from\s+[^)\]]+[\)\]]/gi, ' ')
    .replace(/\bfrom\s+["'‘“][^"'\”]+["'’”]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasWholePhraseMatch(haystack: string, phrase: string): boolean {
  if (!haystack || !phrase) return false;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(haystack);
}

export function matchesCanonicalOriginalArtist(title: string, artist: string, album = ''): boolean {
  const key = canonicalClassicTitleKey(title);
  if (!key) return false;
  const resolvedKey = CANONICAL_CLASSIC_TITLE_ALIASES[key] || key;
  const rawHay = normalizeArtistAlbumHay(artist, album);
  const normA = normalizeArtistAlbumHay(artist, stripFromTagFromAlbum(album));
  if (!normA) return false;
  const isRemakeRelease = REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(rawHay);
  const matchedKey = findBestCanonicalKey(CANONICAL_ORIGINAL_ARTISTS, key, resolvedKey);
  if (!matchedKey) return false;
  if (isRemakeRelease && (CANONICAL_CLASSIC_ORIGINALS[matchedKey] || CANONICAL_CLASSIC_ORIGINALS[resolvedKey])) {
    return false;
  }
  const origArtists = CANONICAL_ORIGINAL_ARTISTS[matchedKey] || [];
  return origArtists.some((oa) => hasWholePhraseMatch(normA, normalizeArtistAlbumHay(oa)));
}

export function matchesCanonicalClassicOriginal(title: string, artist: string, album = ''): boolean {
  const key = canonicalClassicTitleKey(title);
  if (!key) return false;
  const resolvedKey = CANONICAL_CLASSIC_TITLE_ALIASES[key] || key;
  const rawHay = normalizeArtistAlbumHay(artist, album);
  const hay = normalizeArtistAlbumHay(artist, stripFromTagFromAlbum(album));
  if (!hay) return false;
  if (REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(rawHay)) return false;
  const matchedKey = findBestCanonicalKey(CANONICAL_CLASSIC_ORIGINALS, key, resolvedKey);
  if (!matchedKey) return false;
  const origMarkers = CANONICAL_CLASSIC_ORIGINALS[matchedKey] || [];
  return origMarkers.some((m) => hasWholePhraseMatch(hay, normalizeArtistAlbumHay(m)));
}

export function isEraAuthenticArtist(artist: string): boolean {
  return ERA_CLASSIC_ARTISTS_RE.test(String(artist || ''));
}

export type EraDecade = '1970s' | '1980s' | '1990s' | '2000s' | null;

export interface EraIntentResult {
  wantsOriginalVersion: boolean;
  wantsClassicEra: boolean;
  targetDecade: EraDecade;
  cleanWithoutEra: string;
}

const ERA_TOKEN_STRIP_RE =
  /\b(?:original(?:\s+(?:song|track|version|hindi|old))?|og\s+(?:song|version)|purana|purane|evergreen|golden\s+era|retro|old\s+(?:hindi|english|bollywood|classic|song)|90s|1990s|80s|1980s|70s|1970s|00s|2000s)\b/gi;

export function detectEraIntent(rawQuery: string): EraIntentResult {
  const q = String(rawQuery || '').trim();
  const explicitOriginal = /\b(?:original(?:\s+(?:song|track|version|hindi|old))?|og\s+(?:song|version))\b/i.test(q);
  const has90s = /\b(?:90s|1990s|nineties|199\d)\b/i.test(q);
  const has80s = /\b(?:80s|1980s|eighties|198\d)\b/i.test(q);
  const has70s = /\b(?:70s|1970s|seventies|197\d)\b/i.test(q);
  const has00s = /\b(?:00s|2000s|200[0-8])\b/i.test(q);
  const hasRetroWords = /\b(?:retro|classic|evergreen|golden\s+era|purana|purane|old\s+(?:song|track|version|hindi|english|bollywood|classic))\b/i.test(
    q
  ) || /\bold$/i.test(q);

  let targetDecade: EraDecade = null;
  if (has90s) targetDecade = '1990s';
  else if (has80s) targetDecade = '1980s';
  else if (has70s) targetDecade = '1970s';
  else if (has00s) targetDecade = '2000s';

  const wantsClassicEra = Boolean(explicitOriginal || targetDecade || hasRetroWords);
  const cleanWithoutEra = wantsClassicEra
    ? q.replace(ERA_TOKEN_STRIP_RE, ' ').replace(/\s+/g, ' ').trim()
    : q;

  return {
    wantsOriginalVersion: explicitOriginal || has90s || has80s || has70s || hasRetroWords,
    wantsClassicEra,
    targetDecade,
    cleanWithoutEra: cleanWithoutEra.length >= 2 ? cleanWithoutEra : q,
  };
}

export interface SemanticSongClueRule {
  pattern: RegExp;
  title: string;
  artist: string;
  album?: string;
  year?: string;
  language?: string;
  genre?: string;
}

export const SEMANTIC_SONG_CLUE_RULES: SemanticSongClueRule[] = [
  // Famous non-lyric / scene / meme / TV show / film / 90s classic clues
  {
    pattern: /\b(stranger\s*things|max\s*vecna|upside\s*down\s*song|running\s*up\s*(?:that|the)\s*hill|kate\s*bush)\b/i,
    title: 'Running Up That Hill (A Deal With God)',
    artist: 'Kate Bush',
    album: 'Hounds of Love',
    year: '1985',
    language: 'english',
    genre: '80s Pop',
  },
  {
    pattern: /\b(peaky\s*blinders\s*(?:theme|intro|song|opening)|red\s*right\s*hand|nick\s*cave)\b/i,
    title: 'Red Right Hand',
    artist: 'Nick Cave & The Bad Seeds',
    album: 'Let Love In',
    year: '1994',
    language: 'english',
    genre: 'Rock',
  },
  {
    pattern: /\b(bobby\s*deol.*?(?:entry|animal|jamal|glass|wine)|abrar.*?entry|jamal\s*kudu)\b/i,
    title: 'Abrar’s Entry | Jamal Kudu',
    artist: 'Harshvardhan Rameshwar, Choir',
    album: 'Animal',
    year: '2023',
    language: 'hindi',
    genre: 'Soundtrack',
  },
  {
    pattern: /\b(spider[-\s]*man.*?(?:miles\s*morales|sunflower)|(?:sunflower|post\s*malone).*?miles\s*morales)\b/i,
    title: 'Sunflower - Spider-Man: Into the Spider-Verse',
    artist: 'Post Malone, Swae Lee',
    album: 'Spider-Man: Into the Spider-Verse',
    year: '2018',
    language: 'english',
    genre: 'Pop',
  },
  {
    pattern: /\b(titanic\s*(?:song|theme|movie\s*song|heart)|jack\s*and\s*rose\s*song|near\s*far\s*wherever\s*you\s*are)\b/i,
    title: 'My Heart Will Go On',
    artist: 'Celine Dion',
    album: 'Let’s Talk About Love',
    year: '1997',
    language: 'english',
    genre: '90s Ballad',
  },
  {
    pattern: /\b((?:yellow|peeli|pili)\s*(?:saree|saaree|sari).*?(?:rain|barish|baarish|akshay|raveena|90s)|(?:akshay|raveena).*?rain\s*song|tip\s*tip\s*barsa)\b/i,
    title: 'Tip Tip Barsa Paani',
    artist: 'Udit Narayan, Alka Yagnik',
    album: 'Mohra',
    year: '1994',
    language: 'hindi',
    genre: '90s Bollywood',
  },
  {
    pattern: /\b(tu\s*cheez\s*badi\s*hai\s*mast|raveena\s*tandon.*?mast\s*mast)\b/i,
    title: 'Tu Cheez Badi Hai Mast Mast',
    artist: 'Udit Narayan, Kavita Krishnamurthy',
    album: 'Mohra',
    year: '1994',
    language: 'hindi',
    genre: '90s Bollywood',
  },
  {
    pattern: /\b(ddlj.*?(?:train|mustard|sarson|khet|song)|(?:shah\s*rukh|srk|kajol).*?(?:mustard|sarson|tujhe\s*dekha)|tujhe\s*dekha\s*to\s*(?:ye|yeh)\s*jaana\s*sanam)\b/i,
    title: 'Tujhe Dekha To',
    artist: 'Kumar Sanu, Lata Mangeshkar',
    album: 'Dilwale Dulhania Le Jayenge',
    year: '1995',
    language: 'hindi',
    genre: '90s Bollywood',
  },
  {
    pattern: /\b(jo\s*jeeta\s*wohi\s*sikandar.*?(?:slow|cycle|song)|aamir\s*khan.*?(?:pehla|first\s*love|cycle)|udta\s*hi\s*phirun\s*in\s*hawaa?on)\b/i,
    title: 'Pehla Nasha',
    artist: 'Udit Narayan, Sadhana Sargam',
    album: 'Jo Jeeta Wohi Sikandar',
    year: '1992',
    language: 'hindi',
    genre: '90s Bollywood',
  },
  {
    pattern: /\b((?:shah\s*rukh|srk|malaika).*?train\s*(?:roof|dance|song)|dil\s*se.*?train\s*song|chal\s*chaiyya\s*chaiyya)\b/i,
    title: 'Chaiyya Chaiyya',
    artist: 'Sukhwinder Singh, Sapna Awasthi',
    album: 'Dil Se..',
    year: '1998',
    language: 'hindi',
    genre: '90s Bollywood',
  },
  {
    pattern: /\b(anil\s*kapoor.*?(?:1942|ek\s*ladki)|ek\s*ladki\s*ko\s*dekha\s*to\s*aisa\s*laga|jaise\s*khilta\s*gulab)\b/i,
    title: 'Ek Ladki Ko Dekha To',
    artist: 'Kumar Sanu',
    album: '1942: A Love Story',
    year: '1994',
    language: 'hindi',
    genre: '90s Bollywood',
  },
  {
    pattern: /\b(shah\s*rukh|srk|kajol).*?(?:basketball|rain\s*dance|kuch\s*kuch)|tum\s*paas\s*aaye\s*yoon\s*muskuraye\b/i,
    title: 'Kuch Kuch Hota Hai',
    artist: 'Udit Narayan, Alka Yagnik',
    album: 'Kuch Kuch Hota Hai',
    year: '1998',
    language: 'hindi',
    genre: '90s Bollywood',
  },
  {
    pattern: /\b(salman\s*khan.*?(?:shirtless|guitar|o\s*o\s*jaane)|o+\s*jaane\s*jaana\s*dhoondhe\s*tujhe\s*deewana)\b/i,
    title: 'O O Jaane Jaana',
    artist: 'Kamaal Khan',
    album: 'Pyaar Kiya To Darna Kya',
    year: '1998',
    language: 'hindi',
    genre: '90s Bollywood',
  },
  {
    pattern: /\b(madhuri\s*dixit.*?(?:dhak\s*dhak|purple\s*saree|didi\s*tera)|dhak\s*dhak\s*karne\s*laga)\b/i,
    title: 'Dhak Dhak Karne Laga',
    artist: 'Anuradha Paudwal, Udit Narayan',
    album: 'Beta',
    year: '1992',
    language: 'hindi',
    genre: '90s Bollywood',
  },
  {
    pattern: /\b(sunny\s*deol.*?(?:border|sandese)|sandese\s*aate\s*hain\s*humein\s*tadpate)\b/i,
    title: 'Sandese Aate Hain',
    artist: 'Sonu Nigam, Roop Kumar Rathod',
    album: 'Border',
    year: '1997',
    language: 'hindi',
    genre: '90s Bollywood',
  },
  {
    pattern: /\b(govinda.*?(?:tan\s*tana\s*tan|9\s*se\s*12|chalti\s*hai\s*kya)|tan\s*tana\s*tan\s*tan\s*tan\s*tara)\b/i,
    title: 'Tan Tana Tan Tan Tan Tara',
    artist: 'Abhijeet, Poornima',
    album: 'Judwaa',
    year: '1997',
    language: 'hindi',
    genre: '90s Bollywood',
  },
  {
    pattern: /\b(wednesday\s*(?:addams\s*)?dance\s*song|jenna\s*ortega\s*dance|dance\s*dance\s*with\s*my\s*hands\s*above\s*my\s*head)\b/i,
    title: 'Bloody Mary',
    artist: 'Lady Gaga',
    album: 'Born This Way',
    year: '2011',
    language: 'english',
    genre: 'Pop',
  },
  {
    pattern: /\b(friends\s*(?:tv\s*)?(?:theme|intro|opening)\s*song|so\s*no\s*one\s*told\s*you\s*life\s*was\s*gonna\s*be\s*this\s*way)\b/i,
    title: "I'll Be There for You (Theme From \"Friends\")",
    artist: 'The Rembrandts',
    album: 'L.P.',
    year: '1995',
    language: 'english',
    genre: '90s Pop',
  },
  {
    pattern: /\b(rick\s*roll|never\s*gonna\s*give\s*you\s*up\s*never\s*gonna\s*let\s*you\s*down)\b/i,
    title: 'Never Gonna Give You Up',
    artist: 'Rick Astley',
    album: 'Whenever You Need Somebody',
    year: '1987',
    language: 'english',
    genre: '80s Pop',
  },
  {
    pattern: /\b((?:80s|90s|sexy|romantic)?\s*sax(?:ophone)?\s*(?:intro|meme|song)|never\s*gonna\s*dance\s*again\s*guilty\s*feet)\b/i,
    title: 'Careless Whisper',
    artist: 'George Michael',
    album: 'Make It Big',
    year: '1984',
    language: 'english',
    genre: '80s Pop',
  },
  {
    pattern: /\b(tell\s*me\s*why\s*ain.?t\s*nothin(?:g)?\s*but\s*a\s*(?:heartache|mistake)|backstreet\s*boys\s*tell\s*me\s*why)\b/i,
    title: 'I Want It That Way',
    artist: 'Backstreet Boys',
    album: 'Millennium',
    year: '1999',
    language: 'english',
    genre: '90s Pop',
  },
  {
    pattern: /\b(if\s*you\s*wanna\s*be\s*my\s*lover|zig\s*a\s*zig\s*ah)\b/i,
    title: 'Wannabe',
    artist: 'Spice Girls',
    album: 'Spice',
    year: '1996',
    language: 'english',
    genre: '90s Pop',
  },
  {
    pattern: /\b(what\s*is\s*love\s*baby\s*don.?t\s*hurt\s*me|night\s*at\s*the\s*roxbury\s*song)\b/i,
    title: 'What Is Love',
    artist: 'Haddaway',
    album: 'The Album',
    year: '1993',
    language: 'english',
    genre: '90s Eurodance',
  },
  {
    pattern: /\b(load\s*up\s*on\s*guns\s*(?:and\s*)?bring\s*your\s*friends|with\s*the\s*lights\s*out\s*it.?s\s*less\s*dangerous|here\s*we\s*are\s*now\s*entertain\s*us)\b/i,
    title: 'Smells Like Teen Spirit',
    artist: 'Nirvana',
    album: 'Nevermind',
    year: '1991',
    language: 'english',
    genre: '90s Rock',
  },
  {
    pattern: /\b(maybe\s*you.?re\s*gonna\s*be\s*the\s*one\s*that\s*saves\s*me|after\s*all\s*you.?re\s*my\s*wonderwall)\b/i,
    title: 'Wonderwall',
    artist: 'Oasis',
    album: "(What's the Story) Morning Glory?",
    year: '1995',
    language: 'english',
    genre: '90s Rock',
  },
  {
    pattern: /\b(whitney\s*houston.*?(?:bodyguard|always\s*love)|bodyguard\s*movie\s*song|and\s*i+\s*will\s*always\s*love\s*you)\b/i,
    title: 'I Will Always Love You',
    artist: 'Whitney Houston',
    album: 'The Bodyguard',
    year: '1992',
    language: 'english',
    genre: '90s R&B',
  },
  {
    pattern: /\b(hit\s*me\s*baby\s*one\s*more\s*time|my\s*loneliness\s*is\s*killing\s*me)\b/i,
    title: '...Baby One More Time',
    artist: 'Britney Spears',
    album: '...Baby One More Time',
    year: '1998',
    language: 'english',
    genre: '90s Pop',
  },
  {
    pattern: /\b(i\s*don.?t\s*want\s*no\s*scrub|hanging\s*out\s*the\s*passenger\s*side)\b/i,
    title: 'No Scrubs',
    artist: 'TLC',
    album: 'FanMail',
    year: '1999',
    language: 'english',
    genre: '90s R&B',
  },
  {
    pattern: /\b(rocky\s*(?:movie\s*)?(?:training|boxing|theme)|eye\s*of\s*the\s*tiger)\b/i,
    title: 'Eye of the Tiger',
    artist: 'Survivor',
    album: 'Eye of the Tiger',
    year: '1982',
    language: 'english',
    genre: '80s Rock',
  },
  {
    pattern: /\b(fast\s*(?:and|&)\s*furious.*?(?:paul\s*walker|ending|tribute)|it.?s\s*been\s*a\s*long\s*day\s*without\s*you\s*my\s*friend)\b/i,
    title: 'See You Again',
    artist: 'Wiz Khalifa, Charlie Puth',
    album: 'Furious 7',
    year: '2015',
    language: 'english',
    genre: 'Hip-Hop',
  },
  {
    pattern: /\b(squid\s*game\s*(?:theme|pink\s*soldiers|round\s*and\s*round|mingle))\b/i,
    title: 'Way Back Then',
    artist: 'Jung Jaeil',
    album: 'Squid Game',
    year: '2021',
    language: 'korean',
    genre: 'Soundtrack',
  },
  {
    pattern: /\b(rrr\s*(?:dance|oscar|song|naatu)|natu\s*natu)\b/i,
    title: 'Naatu Naatu',
    artist: 'Rahul Sipligunj, Kaala Bhairava, M.M. Keeravaani',
    album: 'RRR',
    year: '2022',
    language: 'telugu',
    genre: 'South Indian',
  },
  {
    pattern: /\b(kantara\s*(?:climax|god|scream|song|varaha)|varaha\s*roopam)\b/i,
    title: 'Varaha Roopam',
    artist: 'Sai Vignesh, B. Ajaneesh Loknath',
    album: 'Kantara',
    year: '2022',
    language: 'kannada',
    genre: 'South Indian',
  },
  {
    pattern: /\b(deadpool\s*(?:and|&)?\s*wolverine\s*(?:dance|opening|intro)|bye\s*bye\s*bye\s*deadpool)\b/i,
    title: 'Bye Bye Bye',
    artist: '*NSYNC',
    album: 'No Strings Attached',
    year: '2000',
    language: 'english',
    genre: 'Pop',
  },
  {
    pattern: /\b(kantara|pushpa)\b.*?\bsr[iy]valli\b/i,
    title: 'Srivalli',
    artist: 'Sid Sriram, Javed Ali',
    album: 'Pushpa: The Rise',
    year: '2021',
    language: 'hindi',
    genre: 'South Indian',
  },
  {
    pattern: /\b(pushpa.*?(?:jhukega|entry|item|sam)|oo\s*antava)\b/i,
    title: 'Oo Antava Oo Oo Antava',
    artist: 'Indravathi Chauhan, Devi Sri Prasad',
    album: 'Pushpa: The Rise',
    year: '2021',
    language: 'telugu',
    genre: 'South Indian',
  },
];
