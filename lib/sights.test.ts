import { describe, expect, it } from "vitest";
import { isEvent, isSomebody, rankSights } from "./wikiPlaces";

/** A list as Wikipedia sends it, most read first */
const pages = (lines: [string, string][]) => lines.map(([title, description], i) => ({ pageid: i + 1, title, index: i, description, coordinates: [{ lat: 1, lon: 1 }], pageviews: { d: 9000 - i } }));
const offered = (lines: [string, string][]) => rankSights(pages(lines), "Somewhere").map((p) => p.title);
const both = (line: string) => line.split(" | ") as [string, string];

describe("only places one can go to are offered as sights", () => {
  // The most read articles with a pin, as Wikipedia sent them in December 2026
  const munich: [string, string][] = [
    ["FC Bayern Munich", "Association football club in Germany"],
    ["Sturmabteilung", "Nazi Party's original paramilitary wing"],
    ["Dachau concentration camp", "Nazi concentration camp in Germany (1933–1945)"],
    ["Beer Hall Putsch", "Failed 1923 Nazi coup attempt in Munich, Germany"],
    ["Munich air disaster", "1958 aviation accident in West Germany"],
    ["TSV 1860 Munich", "German sports club"],
    ["Bavarian Soviet Republic", "1919 unrecognized socialist state in Germany"],
    ["Nymphenburg Palace", "Baroque palace in Munich, Germany"],
    ["Oktoberfest", "World's largest folk festival"],
    ["Federal Intelligence Service", "Foreign intelligence agency of Germany"],
    ["Munich Residenz", "Palace in Munich, Germany"],
    ["Frauenkirche, Munich", "Church in Bavaria, Germany"],
    ["Hofbräuhaus am Platzl", "Beer hall in the city center of Munich, Bavaria, Germany"],
    ["Max Planck Society", "Association of German research institutes"],
    ["Bayerischer Rundfunk", "Public-service radio and television broadcaster based in Munich"],
    ["Landtag of Bavaria", "State legislature in Germany"],
    ["Upper Bavaria", "Regierungsbezirk in Bavaria, Germany"],
    ["Munich S-Bahn", "Electric rail transit system in Germany"],
  ];
  const paris: [string, string][] = [
    ["Eiffel Tower", "Tower in Paris, France"],
    ["Death of Diana, Princess of Wales", "1997 fatal car crash in Paris, France"],
    ["Notre-Dame de Paris", "Cathedral in Paris, France, built 1163–1345"],
    ["First French Empire", "France under Napoleon Bonaparte from 1804 to 1815"],
    ["Hermès", "French luxury goods manufacturer"],
    ["Palace of Versailles", "Former royal residence in Versailles, France"],
    ["Arc de Triomphe", "Triumphal arch in Paris, France"],
    ["French Third Republic", "Government of France from 1870 to 1940"],
    ["Paris FC", "Association football club in France"],
    ["Louvre", "Art museum in Paris, France"],
    ["Second French Empire", "France under Napoleon III (1852–1870)"],
    ["Catacombs of Paris", "Underground ossuary in France"],
    ["Louis Vuitton", "French international fashion house"],
    ["Paris Commune", "1871 revolutionary city council in France"],
    ["Renault", "French multinational automobile manufacturer"],
    ["French First Republic", "Government of France from 1792 to 1804"],
    ["Panthéon", "National mausoleum in Paris"],
    ["Storming of the Bastille", "Major event of the French Revolution"],
    ["Moulin Rouge", "Cabaret in Paris, France"],
    ["Bastille", "Fortress in Paris (1370 – 1789)"],
    ["National Assembly (France)", "Lower house of the French Parliament"],
    ["Les Invalides", "Building complex in Paris, France"],
  ];

  it("Munich and Paris begin with what people go to see", () => {
    expect(offered(munich)).toEqual(["Dachau concentration camp", "Nymphenburg Palace", "Oktoberfest", "Munich Residenz", "Frauenkirche, Munich", "Hofbräuhaus am Platzl"]);
    expect(offered(paris)).toEqual(["Eiffel Tower", "Notre-Dame de Paris", "Palace of Versailles", "Arc de Triomphe", "Louvre", "Catacombs of Paris", "Panthéon", "Moulin Rouge", "Bastille", "Les Invalides"]);
  });

  /** Where, what is offered there, and what is not */
  const PLACES: [string, string[], string[]][] = [
    ["Interlaken", ["Jungfrau | Mountain summit in the Bernese Alps", "Schilthorn | Mountain summit in the Bernese Alps", "Unspunnenfest | Festival of Swiss culture held in Interlaken", "Eiger | Mountain in the Bernese Alps"], ["1988 Interlaken avalanche | Avalanche in Switzerland"]],
    ["Zermatt", ["Dufourspitze | Highest mountain summit of Switzerland", "Matterhorn | Mountain in the Alps"], ["First ascent of the Matterhorn | 1865 mountaineering expedition"]],
    ["New York (Coney Island)", ["Coney Island Cyclone | Wooden roller coaster in Brooklyn, New York", "Tornado (Coney Island) | Former roller coaster in Brooklyn", "Mermaid Parade | Annual art parade in Coney Island", "Wonder Wheel | Ferris wheel at Coney Island, New York"], ["New York Yankees | Major League Baseball team in New York City", "CBS | American television and radio network", "Triangle Shirtwaist Factory fire | 1911 fire in New York City"]],
    ["Orlando", ["The Incredible Hulk Coaster | Launched roller coaster at Universal Islands of Adventure", "Magic Kingdom | Theme park at Walt Disney World"], ["Orlando Magic | National Basketball Association team in Orlando, Florida", "Pulse nightclub shooting | 2016 mass shooting in Orlando, Florida"]],
    ["Lisbon", ["Belém Tower | Fortified tower in Lisbon, Portugal", "Jerónimos Monastery | Monastery in Lisbon, Portugal"], ["Kingdom of Portugal | 1139–1910 country in Southwestern Europe", "Portuguese Empire | Colonial empire of Portugal (1415–1999)", "First Portuguese Republic | Government of Portugal from 1910 to 1926"]],
    ["Berlin", ["Berlin Wall | Barrier that once enclosed West Berlin", "Reichstag building | Parliament building in Berlin, Germany"], ["Nazi Germany | Germany from 1933 to 1945", "Weimar Republic | Germany from 1918 to 1933", "German Empire | Germany from 1871 to 1918"]],
    ["London", ["Notting Hill Carnival | Annual Caribbean carnival in London", "Harrods | Department store in London, England"], ["Gunpowder Plot | 1605 failed attempt to assassinate King James I", "Great Exhibition | 1851 international exhibition in Hyde Park, London", "Arsenal F.C. | Association football club in London, England"]],
    ["Rome (more)", ["Largo di Torre Argentina | Archaeological site and square in Rome, Italy", "Mouth of Truth | Ancient marble mask in Rome, Italy"], ["Roman Empire | Period of Imperial Rome following the Republic (27 BC–AD 476/1453)", "Papal States | Territories in Italy under the rule of the Pope", "Swiss Guard | Armed forces of Vatican City"]],
    ["Athens", ["Acropolis of Athens | Ancient citadel above the city of Athens, Greece", "Parthenon | Temple on the Athenian Acropolis, Greece"], ["Delian League | Association of Greek city-states", "Classical Athens | City-state in ancient Greece", "Panathinaikos F.C. | Greek association football club"]],
    ["Hampi", ["Vijayanagara | Ancient city in Karnataka, India", "Virupaksha Temple, Hampi | Hindu temple in Hampi, Karnataka, India"], ["Vijayanagara Empire | Hindu empire in Southern India (1336–1646)", "Kingdom of Kishkindha | Kingdom in Hindu epic Ramayana", "Battle of Talikota | 1565 battle in the Deccan"]],
    ["Agra", ["Taj Mahotsav | Annual cultural festival at Agra", "Taj Mahal | Marble mausoleum in Agra, India"], ["Mughal Empire | 1526–1857 empire in South Asia", "Battle of Agra | 1857 conflict of the Indian Rebellion", "Agra summit | 2001 summit between India and Pakistan"]],
    ["Jaipur", ["Jaipur Literature Festival | Annual literary festival in Jaipur, India", "Amber Fort | Fort in Rajasthan, India"], ["Rajasthan Royals | Indian Premier League franchise cricket team", "Rajasthan High Court | High Court for Indian state of Rajasthan", "Jaipur State | Princely state of India"]],
    ["Mumbai", ["Gateway of India | Arch-monument in Mumbai, India", "Taj Mahal Palace Hotel | Hotel in Mumbai, India"], ["Shiv Sena | Political party in India", "Mumbai Indians | Mumbai-based franchise cricket team in the Indian Premier League", "Tata Group | Indian multinational conglomerate"]],
    ["Delhi", ["Red Fort | Historic Mughal fort in Delhi, India", "Qutb Minar | Minaret in Delhi, India"], ["Delhi Sultanate | Sultanate in the Indian subcontinent (1206–1526)", "Aam Aadmi Party | Political party in India", "Supreme Court of India | Apex judicial court of the Republic of India"]],
    ["Gokarna and Goa", ["Goa Carnival | Annual carnival in Goa, India", "Basilica of Bom Jesus | Roman Catholic basilica in Goa, India"], ["Goa Inquisition | Portuguese colonial-era inquisition in India", "FC Goa | Indian professional football club", "Portuguese India | State of the Portuguese Empire (1505–1961)"]],
    ["Kedarnath", ["Kedarnath Temple | Hindu temple in Uttarakhand, India", "Kedarnath (mountain) | Mountain in the Himalayas, India"], ["2013 North India floods | Natural disaster in India"]],
    ["Tirupati", ["Srivari Brahmotsavam | Annual festival at Tirumala", "Venkateswara Temple, Tirumala | Hindu temple in Tirumala, India"], ["Tirumala Tirupati Devasthanams | Independent trust that manages temples in Andhra Pradesh", "2025 Tirupati stampede | Crowd crush in India"]],
    ["Leh", ["Hemis Festival | Annual Buddhist festival in Ladakh", "Leh Palace | Former royal palace in Leh, Ladakh, India"], ["Namgyal dynasty of Ladakh | Rulers of the Kingdom of Ladakh", "2010 Ladakh floods | Natural disaster in India"]],
    ["Shillong", ["Elephant Falls | Waterfall in Meghalaya, India", "Umiam Lake | Reservoir in Meghalaya, India"], ["Assam Rifles | Paramilitary force of India", "Shillong Lajong FC | Indian football club", "Eastern Air Command (India) | Command of the Indian Air Force"]],
    ["Kathmandu", ["Boudhanath | Buddhist stupa in Kathmandu, Nepal", "Pashupatinath Temple | Hindu temple in Kathmandu, Nepal"], ["Kingdom of Nepal | 1768–2008 kingdom in South Asia", "Nepali Congress | Political party in Nepal", "Nepal Army | Land warfare branch of the Nepali Armed Forces"]],
    ["Bangkok", ["Grand Palace | Royal complex in Bangkok, Thailand", "Wat Arun | Buddhist temple in Bangkok, Thailand"], ["Rattanakosin Kingdom (1782–1932) | Fourth Siamese kingdom", "Muangthong United F.C. | Football club in Thailand", "Thammasat University massacre | 1976 attack on student protesters in Bangkok"]],
    ["Siem Reap", ["Angkor Wat | Buddhist temple complex in Cambodia", "Angkor Thom | Last capital city of Khmer empire"], ["Khmer Empire | Southeast Asian empire (802–1431)"]],
    ["Taipei", ["Shilin Night Market | Night market in Taipei, Taiwan", "Taipei 101 | Skyscraper in Taipei, Taiwan"], ["Republic of Formosa | Short-lived 1895 republic in Taiwan", "Kuomintang | Political party in Taiwan", "EVA Air | Flag carrier airline of Taiwan"]],
    ["Tokyo", ["Sensō-ji | Buddhist temple in Tokyo, Japan", "Meiji Shrine | Shinto shrine in Tokyo, Japan"], ["Empire of Japan | Period of Japan from 1868 to 1947", "Tokugawa shogunate | Japanese feudal military government from 1603 to 1868", "Sony | Japanese multinational conglomerate"]],
    ["Kyoto", ["Gion Matsuri | Annual festival held in Kyoto, Japan", "Fushimi Inari-taisha | Shinto shrine in Kyoto, Japan"], ["Kyoto Protocol | 1997 international treaty to reduce greenhouse gas emissions", "Shinsengumi | Special police force of the Bakumatsu era", "Nintendo | Japanese video game company"]],
    ["Beijing", ["Forbidden City | Imperial palace complex in Beijing, China", "Tiananmen Square | City square in Beijing, China"], ["Qing dynasty | Imperial dynasty of China (1644–1912)", "Chinese Communist Party | Founding and ruling party of the People's Republic of China", "National People's Congress | National legislature of China"]],
    ["Istanbul", ["Hagia Sophia | Mosque and former church in Istanbul, Turkey", "Topkapı Palace | Museum and former royal palace in Istanbul, Turkey"], ["Byzantine Empire | Continuation of the Roman Empire", "Ottoman Empire | Turkish empire (c. 1299–1922)", "Galatasaray S.K. | Turkish sports club"]],
    ["Cairo", ["Memphis, Egypt | Ancient capital of Inebu-hedj, Egypt", "Heliopolis (ancient Egypt) | Ancient city in Egypt", "Great Pyramid of Giza | Largest pyramid in the Giza Necropolis, Egypt"], ["Fatimid Caliphate | Isma'ili Shi'a caliphate (909–1171)", "Muslim Brotherhood | Transnational Sunni Islamist organization", "Arab League | Regional organization of Arab states"]],
    ["Petra", ["Al-Khazneh | Temple in Petra, Jordan", "Ad Deir, Petra | Monumental building carved out of rock in Petra, Jordan"], ["Nabataean Kingdom | Arab kingdom of the Nabataeans in classical antiquity"]],
    ["Tunis", ["Carthage | Archaeological site in Tunisia", "Bardo National Museum (Tunis) | Museum in Tunis, Tunisia"], ["Ancient Carthage | Phoenician city-state and empire", "Punic Wars | Wars between Rome and Carthage", "Siege of Carthage (Third Punic War) | Siege during the Third Punic War"]],
    ["Merida (Yucatan)", ["Chichen Itza | Pre-Columbian Maya city in Mexico", "Uxmal | Ancient Maya city in present-day Mexico", "Mayapan | Pre-Columbian Maya site in Mexico"], ["Republic of Yucatán | 1841–1848 state in North America", "Caste War of Yucatán | 1847–1901 Maya revolt in Mexico"]],
    ["Cusco", ["Machu Picchu | 15th-century Inca citadel in Peru", "Sacsayhuamán | Inca citadel near Cusco, Peru"], ["Inca Empire | 1438–1533 empire in South America", "Siege of Cusco | 1536–1537 siege in Peru"]],
    ["Queenstown", ["Queenstown Winter Festival | Annual winter festival in New Zealand", "The Remarkables | Mountain range in New Zealand"], []],
    ["Napa", ["Robert Mondavi Winery | Winery in Napa Valley, California", "Castello di Amorosa | Winery in Napa Valley, California"], ["2014 South Napa earthquake | Earthquake in California", "Vintage Wine Estates | American wine company"]],
    ["Dublin", ["Guinness Storehouse | Tourist attraction in Dublin, Ireland", "Guinness Brewery | Brewery in Dublin, Ireland"], ["Sinn Féin | Irish republican political party", "Ryanair | Irish low-cost airline", "RTÉ | Irish public service broadcaster"]],
    ["Bruges", ["Belfry of Bruges | Medieval bell tower in Bruges, Belgium", "De Halve Maan Brewery | Brewery in Bruges, Belgium"], ["Club Brugge KV | Belgian professional football club", "Hanseatic League | Trade confederation in Northern Europe", "Matins of Bruges | 1302 massacre of French soldiers in Bruges"]],
    ["Gettysburg", ["Gettysburg Battlefield | Area of the July 1863 military engagements", "Gettysburg National Cemetery | United States national cemetery"], ["Gettysburg Address | 1863 speech by Abraham Lincoln", "20th Maine Infantry Regiment | Union Army infantry regiment", "Battle of Gettysburg | 1863 battle of the American Civil War"]],
    ["Port Blair", ["Cellular Jail | Colonial prison in the Andaman Islands, India", "Ross Island | Island in the Andamans, India"], ["Japanese occupation of the Andaman Islands | 1942–1945 occupation during World War II", "Homfreyganj massacre | 1944 massacre in the Andaman Islands"]],
    ["Santorini", ["Akrotiri (prehistoric city) | Bronze Age settlement on Santorini, Greece", "Ancient Thera | Ancient city on Santorini, Greece"], ["Minoan eruption | Major volcanic eruption around 1600 BC", "MS Sea Diamond | Cruise ship that sank near Santorini in 2007"]],
    ["Shirdi", ["Sai Baba Temple | Temple in Shirdi, India", "Dwarkamai | Mosque in Shirdi, India"], ["Sai Baba of Shirdi | Indian spiritual master and saint"]],
    ["Wagah", ["Wagah-Attari border ceremony | Daily military practice at the India–Pakistan border", "Partition Museum | Museum in Amritsar, India"], ["Sikh Empire | Empire in the Indian subcontinent (1799–1849)", "Shiromani Akali Dal | Indian political party", "Partition of India | 1947 division of British India"]],
    ["Hong Kong", ["1881 Heritage | Shopping mall and hotel in Tsim Sha Tsui, Hong Kong", "Star Ferry | Passenger ferry service operator in Hong Kong"], ["British Hong Kong | British colony from 1841 to 1997", "Cathay Pacific | Flag carrier airline of Hong Kong", "Battle of Hong Kong | 1941 battle of the Pacific War"]],
    ["Edinburgh", ["Edinburgh Festival Fringe | Annual performing arts festival in Edinburgh", "Edinburgh Castle | Historic castle in Edinburgh, Scotland"], ["Kingdom of Scotland | Historic kingdom in the north of Britain", "Scottish Parliament | Devolved legislature of Scotland", "Heart of Midlothian F.C. | Association football club in Edinburgh, Scotland"]],
    ["Pattadakal and Badami", ["Badami cave temples | Complex of temples in Karnataka, India", "Pattadakal | Complex of Hindu and Jain temples in Karnataka, India"], ["Chalukya dynasty | Indian royal dynasty between the 6th and 12th centuries"]],
    ["Venice", ["Carnival of Venice | Annual festival held in Venice, Italy", "Venetian Arsenal | Complex of former shipyards and armories in Venice, Italy"], ["Republic of Venice | 697–1797 maritime republic in northeastern Italy", "Venetian Navy | Naval force of the Republic of Venice", "Venice Film Festival 1938 | 1938 film festival in Venice"]],
    ["Prague", ["Prague astronomical clock | Medieval astronomical clock in Prague, Czech Republic", "Charles Bridge | Historic bridge in Prague, Czech Republic"], ["Kingdom of Bohemia | Monarchy in Central Europe, predecessor of the modern Czech Republic", "Prague Spring | 1968 political liberalization and mass protest in Czechoslovakia", "Czech Philharmonic | Symphony orchestra based in Prague"]],
    ["Boston", ["Boston Tea Party Ships and Museum | Floating museum in Boston, Massachusetts", "Freedom Trail | Walking trail in Boston, Massachusetts"], ["Boston Tea Party | 1773 American protest against British taxation", "Boston Massacre | 1770 confrontation in Boston", "Salem witch trials | Legal proceedings in Massachusetts, 1692–1693"]],
    ["Kolkata", ["Durga Puja in Kolkata | Annual festival in Kolkata, India", "Victoria Memorial, Kolkata | Marble monument and museum in Kolkata, India"], ["Ramakrishna Mission | Hindu religious and spiritual organisation", "Mohun Bagan AC | Indian multi-sports club", "Kolkata Knight Riders | Franchise cricket team in the Indian Premier League"]],
    ["Oahu and Hawaii", ["USS Arizona Memorial | Memorial at Pearl Harbor in Honolulu, Hawaii", "Iolani Palace | Royal palace in Honolulu, Hawaii"], ["Hawaiian Kingdom | 1795–1893 kingdom in the Hawaiian Islands", "Attack on Pearl Harbor | 1941 surprise attack by Japan on the US", "2018 lower Puna eruption | Volcanic eruption in Hawaii"]],
    ["Koh Phangan", ["Full Moon Party | Monthly all-night beach party in Thailand", "Haad Rin | Beach in Thailand"], []],
    ["Others", ["Fall of Foyers | Waterfall in Scotland", "Corryvreckan | Tidal race and whirlpool in Scotland", "Big Pit | Former coal mining operation in Wales", "Bodie, California | Ghost town in California"], []],
    ["Vienna", ["Schönbrunn Palace | Former imperial summer residence in Vienna, Austria", "Hofburg | Former principal imperial palace of the Habsburg dynasty in Vienna"], ["Austria-Hungary | 1867–1918 empire in Central Europe", "Habsburg monarchy | Monarchy in Europe (1282–1918)", "Congress of Vienna | 1814–1815 series of international diplomatic meetings"]],
    ["Seoul", ["Gyeongbokgung | Former royal palace in Seoul, South Korea", "N Seoul Tower | Communication and observation tower in Seoul, South Korea"], ["Joseon | 1392–1897 Korean kingdom", "Samsung | South Korean multinational conglomerate", "Korean Broadcasting System | South Korean public broadcaster"]],
    ["Moscow", ["Moscow Kremlin | Fortified complex in Moscow, Russia", "Red Square | City square in Moscow, Russia"], ["KGB | Main security agency of the Soviet Union", "Tsardom of Russia | 1547–1721 monarchy in Eurasia", "Russian Empire | Empire spanning Europe and Asia (1721–1917)"]],
    ["Krakow", ["Auschwitz concentration camp | German network of concentration and extermination camps in Poland", "Wieliczka Salt Mine | Former salt mine in Wieliczka, Poland"], ["Polish–Lithuanian Commonwealth | 1569–1795 federal state in Europe", "Free City of Cracow | 1815–1846 republic in Central Europe", "Wisła Kraków | Football club"]],
    ["Amsterdam", ["Anne Frank House | Writer's house and biographical museum in Amsterdam", "Heineken Experience | Former brewery and corporate visitor center in Amsterdam"], ["Dutch Republic | 1579–1795 federal republic in northwest Europe", "AFC Ajax | Professional football club in Amsterdam", "Amsterdam Stock Exchange | Stock exchange based in Amsterdam"]],
    ["Brussels", ["Atomium | Landmark building in Brussels, Belgium", "Grand-Place | Central square in Brussels, Belgium"], ["European Union | Supranational political and economic union", "NATO | Intergovernmental military alliance", "European Commission | Executive branch of the European Union"]],
    ["San Francisco", ["Alcatraz Island | Island in San Francisco Bay, California", "Golden Gate Bridge | Suspension bridge in the San Francisco Bay Area"], ["San Francisco 49ers | National Football League franchise in Santa Clara, California", "Twitter | American social networking service", "Grateful Dead | American rock band"]],
    ["Seattle", ["Pike Place Market | Public market in Seattle, Washington, US", "Space Needle | Observation tower in Seattle, Washington, US"], ["Starbucks | American multinational coffeehouse chain", "Nirvana (band) | American rock band"]],
    ["Hyderabad", ["Charminar | Monument and mosque in Hyderabad, India", "Golconda Fort | Fort in Hyderabad, India"], ["Razakars (Hyderabad) | Paramilitary volunteer force in Hyderabad State", "Qutb Shahi dynasty | Ruling dynasty of the Sultanate of Golconda", "All India Majlis-e-Ittehadul Muslimeen | Political party in India"]],
    ["Rameswaram", ["Dhanushkodi | Abandoned town in Tamil Nadu, India", "Ramanathaswamy Temple | Hindu temple in Rameswaram, India"], ["Jaffna Kingdom | 1215–1619 kingdom in northern Sri Lanka", "1964 Rameswaram cyclone | Tropical cyclone in India and Sri Lanka", "Sri Lankan Civil War | 1983–2009 conflict in Sri Lanka"]],
    ["Pune", ["Sawai Gandharva Bhimsen Festival | Annual Hindustani music festival in Pune, India", "Shaniwar Wada | Historical fortification in Pune, India"], ["Maratha Empire | Early modern Indian confederacy", "2010 Pune bombing | Terrorist attack in India", "Battle of Khadki | 1817 battle of the Third Anglo-Maratha War"]],
  ];

  it.each(PLACES)("%s", (_, sights, others) => {
    const left = offered([...others, ...sights].map(both));
    expect(sights.map((s) => both(s)[0]).filter((s) => !left.includes(s))).toEqual([]);
    expect(others.map((s) => both(s)[0]).filter((s) => left.includes(s))).toEqual([]);
  });

  it("goes by what the line says it is, not by a word in it", () => {
    const sights: [string, string][] = [
      ["Vatican City", "Enclaved Holy See's independent city-state"],
      ["Kingdom of Dreams", "Entertainment complex in Gurgaon, India"],
      ["The Public Theater", "Arts organization in New York City"],
      ["Smithsonian Institution", "American museum and research institution"],
      ["New York City Hall", "Seat of New York City's government"],
      ["Panthéon", "National mausoleum in Paris"],
      ["Quirinal Palace", "Official residence of the President of Italy"],
      ["Le Chat Qui Pêche", "Jazz club in Paris, France"],
      ["Star Ferry", "Passenger ferry service operator in Hong Kong"],
      ["Kerala backwaters", "Lagoon network in Kerala, India"],
      ["Staatliches Hofbräuhaus in München", "German brewery"],
      ["Full Moon Party", "Monthly all-night beach party in Thailand"],
      ["Obelisk", "Obelisk, United Kingdom"],
      ["Corryvreckan", "Tidal race and whirlpool in Scotland"],
    ];
    expect(sights.filter(([t, d]) => isEvent(t, d) || isSomebody(t, d))).toEqual([]);
    expect(offered(sights)).toHaveLength(sights.length);
  });

  it("a summit is a mountain, or a meeting when it says whose or when", () => {
    expect(isEvent("Jungfrau", "Mountain summit in the Bernese Alps")).toBe(false);
    expect(isEvent("Stok Kangri", "6153 m summit in Ladakh")).toBe(false);
    expect(isEvent("Agra summit", "2001 summit between India and Pakistan")).toBe(true);
    expect(isEvent("2022 G20 Bali summit", "17th meeting of the G20")).toBe(true);
    expect(isEvent("Bali meeting", "International climate summit")).toBe(true);
  });

  it("a feast of every year stays, one that was held once does not", () => {
    expect(offered([["Oktoberfest", "World's largest folk festival"], ["Urs festival, Ajmer", "Annual festival held at Ajmer, Rajasthan, India"], ["Queens Night Market", "Annual summertime event in New York City"]])).toHaveLength(3);
    expect(offered([["Woodstock", "1969 music festival in Bethel, New York"], ["Exposition Universelle (1900)", "World's Fair held in Paris, France"], ["Paris Masters", "Annual tennis tournament in Paris, France"], ["Paris Motor Show", "Biennial auto show"], ["Fyre Festival", "Fraudulent luxury music festival"]])).toEqual([]);
  });
});

describe("a sight is told by what it is, not by where it is", () => {
  // Real lines, as Wikipedia sent them in December 2026: hidden before and offered now, and the other way round
  const REAL: [string, string[], string[]][] = [
    ["banff", ["Sulphur Mountain Cosmic Ray Station | National Historic Site in Banff NP, Alberta, Canada"], []],
    ["hiroshima", ["Honkawa Elementary School Peace Museum | Museum in Hiroshima, Japan", "Fukuromachi Elementary School Peace Museum | Museum in Hiroshima, Japan"], []],
    ["kochi", ["Chottanikkara Temple | Bhagavathi temple in Ernakulam District, Kerala, India", "Chammanad Devi Temple | Hindu temple in Alappuzha district, Kerala"], []],
    ["munich", ["Allianz Arena | Stadium in Munich, Germany", "Olympiastadion (Munich) | Stadium located in Munich, Germany"], []],
    ["newyork", ["Grand Central Terminal | Railway terminal in Manhattan, New York"], ["2 World Trade Center | Planned skyscraper in Manhattan, New York"]],
    ["paris", ["Shakespeare and Company (bookstore) | English-language bookstore in Paris", "Church of Saint-Jean-le-Rond, Paris | Church in arrondissement of Paris, France"], ["Paris | Capital and largest city of France", "Collège de France | Higher education and research establishment in Paris, France"]],
    ["coney", ["Branson Scenic Railway | Heritage railroad in Branson, Missouri"], []],
    ["goa", ["Chapel of Our Lady of the Mount | Church in State of Goa, India", "Church of Our Lady of the Rosary, Goa | Church in State of Goa, India", "Mapusa Municipal Market | ", "Madhav Govind Rameshwar Temple | Temple in Ponda taluk, Goa State, India"], ["Goa Public Service Commission | Indian government body"]],
    ["interlaken", ["Lake Brienz | Lake in the canton of Berne in Switzerland", "Wengernalp Railway | Rack railway in the Bernese Oberland of Switzerland", "Oberhofen Castle | Castle in the Canton of Bern, Switzerland", "Harderbahn | Funicular railway at Interlaken, Switzerland", "Heimwehfluhbahn | Funicular railway at Interlaken, Canton of Bern, Switzerland", "Thunersee–Beatenberg Funicular | Funicular railway in the canton of Bern, Switzerland", "Burgseeli | Lake in canton of Bern, Switzerland", "Lauterbrunnen–Mürren Mountain Railway | Transport system in the Bernese Oberland area of Switzerland"], []],
    ["lisbon", ["Jerónimos Monastery | Building in Santa Maria de Belém, Lisbon District, Portugal", "Christ the King (Almada) | Church in Setúbal District, Portugal", "Santa Justa Lift | Municipal elevator in Lisbon, Portugal", "Pantheon of the House of Braganza | Building in Lisbon, Lisbon District, Portugal", "Livraria Bertrand | Portuguese book retailer", "Ascensor da Glória | Funicular railway in Lisbon, Portugal", "Monsanto Forest Park | Municipal protected forest in Lisbon, Portugal", "Campo Pequeno Bullring | Building in Lisbon, Lisbon District, Portugal", "Ascensor da Bica | Funicular railway in Lisbon, Portugal", "Prazeres Cemetery | Cemetery in Lisbon, Lisbon District, Portugal", "Igreja da Madalena | Church in Lisbon, Lisbon District, Portugal", "National Museum of Archaeology, Lisbon | Building in Lisbon, Lisbon District, Portugal", "Igreja de Santa Luzia (Lisbon) | Church in Lisbon, Lisbon District, Portugal", "Igreja da Memória | Church in Ajuda, Lisbon District, Portugal"], ["Lisbon | Capital and largest city of Portugal", "Caixa Geral de Depósitos | Portuguese public banking institution", "National Republican Guard (Portugal) | National gendarmerie force of Portugal", "General Directorate of Security (Portugal) | Portuguese criminal police body, 1969 and 1974", "Supreme Court of Justice (Portugal) | Highest court in Portugal", "Portuguese Securities Market Commission | Portuguese financial regulator", "Court of Auditors (Portugal) | High-court in Portugal"]],
    ["london", ["Wembley Stadium | Stadium in London, England", "St Pancras railway station | Railway terminus in London, England"], ["Great Fire of London | 1666 conflagration in England", "Bromley | Town of Greater London", "Judicial Committee of the Privy Council | Judicial body in the United Kingdom"]],
    ["madurai", ["Koodal Azhagar Temple | Perumal temple in Madurai district, Tamil Nadu, India", "Kallalagar Temple | Perumal temple in Madurai district, Tamil Nadu, India", "Subramaniya Swamy Temple, Thiruparankundram | Murugan Temple in Madurai district, Tamil Nadu, India"], []],
    ["rameswaram", ["Pamban Bridge | Railway bridge connecting Pamban Island to mainland India", "New Pamban Bridge | Railway bridge under construction connecting Pamban Island to mainland India"], []],
    ["rome", [], ["Rome | Capital and largest city of Italy"]],
    ["cairo", [], ["Cairo | Capital and largest city of Egypt", "Pharaohs' Golden Parade | 2021 transportation of ancient Egyptian mummies in Cairo", "Fatimid conquest of Egypt | Part of the Fatimid Caliphate's expansion in 969–970", "The Girl in the Blue Bra | 2011 photograph of an Egyptian woman being abused", "Mohandiseen | Planned community in Giza Governorate, Egypt", "Republican Guard headquarters clashes | Clashes between pro-Morsi protesters and the military"]],
    ["dachau", [], ["Dachau liberation reprisals | 1945 mass killing of SS guards by US soldiers", "Malmedy massacre trial | Trial of WWII Nazi Germany war criminal soldiers", "Adolf Hitler's Munich apartment | Apartment owned by Adolf Hitler", "Buchenwald trial | War crime trial"]],
  ];
  // Written lines for more places
  const WRITTEN: [string, string[], string[]][] = [
    ["Nuremberg", ["Nuremberg Castle | Group of medieval fortified buildings in Nuremberg, Germany", "Documentation Center Nazi Party Rally Grounds | Museum in Nuremberg, Germany", "Memorium Nuremberg Trials | Museum in Nuremberg, Germany", "DB Museum | Railway museum in Nuremberg, Germany"], ["Nuremberg trials | Series of military trials at the end of World War II", "Subsequent Nuremberg trials | 1946–1949 trials of Nazi officials", "Doctors' Trial | Post-World War II trial of German doctors for war crimes", "Executions at Nuremberg | 1946 executions of ten Nazi leaders", "Max-Morlock-Stadion | Football stadium in Nuremberg, Germany", "Nürnberg Hauptbahnhof | Railway station in Nuremberg, Germany"]],
    ["Amritsar and Jallianwala", ["Jallianwala Bagh | Historic garden and memorial in Amritsar, India", "Durgiana Temple | Hindu temple in Amritsar district, Punjab, India"], ["Jallianwala Bagh massacre | 1919 mass killing of Indian civilians by the British Army"]],
    ["Lucknow", ["Bara Imambara | Shia shrine in Lucknow, India", "Rumi Darwaza | Gateway in Lucknow, Uttar Pradesh, India", "The Residency, Lucknow | Group of buildings in Lucknow, India"], ["Hazratganj | Shopping area and district in Lucknow, India", "Lucknow Charbagh railway station | Railway station in Uttar Pradesh, India", "Kakori conspiracy | 1925 train robbery in India"]],
    ["Bhopal", ["Sanchi Stupa | Buddhist complex in Raisen District, Madhya Pradesh, India", "Bhimbetka rock shelters | Archaeological site in Raisen district, Madhya Pradesh, India", "Upper Lake (Bhopal) | Lake in Bhopal, India", "Remember Bhopal Museum | Museum in Bhopal, India"], ["Bhopal disaster | 1984 gas leak accident in Bhopal, India", "Union Carbide India Limited | Chemical company in India"]],
    ["Darjeeling", ["Darjeeling Himalayan Railway | Narrow-gauge mountain railway in West Bengal, India", "Tiger Hill, Darjeeling | Hill in Darjeeling district, West Bengal, India", "Padmaja Naidu Himalayan Zoological Park | Zoo in Darjeeling, West Bengal, India"], ["Ghum railway station | Railway station in West Bengal, India", "St. Paul's School, Darjeeling | Boarding school in Darjeeling, India"]],
    ["Ooty", ["Nilgiri Mountain Railway | Railway in Tamil Nadu, India", "Ooty Lake | Artificial lake in Nilgiris district, Tamil Nadu, India", "Government Botanical Garden, Udagamandalam | Garden in Ooty, India"], ["Udagamandalam railway station | Railway station in Tamil Nadu, India", "Nilgiris district | District in Tamil Nadu, India"]],
    ["Shimla", ["Kalka–Shimla Railway | Narrow-gauge railway in North India", "Viceregal Lodge | Historic building in Shimla, India", "Christ Church, Shimla | Church in Shimla district, Himachal Pradesh, India"], ["Simla Agreement | 1972 treaty between India and Pakistan"]],
    ["Mumbai", ["Chhatrapati Shivaji Terminus | Railway terminus and UNESCO World Heritage Site in Mumbai, India", "Elephanta Caves | Cave temples in Raigad district, Maharashtra, India", "Haji Ali Dargah | Mosque and dargah in Mumbai, India"], ["Bombay Stock Exchange | Stock exchange in Mumbai, India", "2008 Mumbai attacks | Terrorist attacks in India", "Wankhede Stadium | Cricket stadium in Mumbai, India", "Churchgate railway station | Railway station in Mumbai, India", "Reserve Bank of India | Central bank of India", "Parel | Neighbourhood in Mumbai, India"]],
    ["Delhi", ["National Rail Museum, New Delhi | Museum in Chanakyapuri, New Delhi, India", "Humayun's Tomb | Tomb in South East Delhi district, India", "Lotus Temple | Bahá'í House of Worship in Delhi, India"], ["Connaught Place, New Delhi | Business district in New Delhi, India", "Uphaar Cinema fire | 1997 fire in Delhi, India", "Indira Gandhi International Airport | Airport in Delhi, India"]],
    ["Coorg", ["Abbey Falls | Waterfall in Kodagu district, Karnataka, India", "Namdroling Monastery | Buddhist monastery in Mysore district, Karnataka, India", "Raja's Seat | Garden in Madikeri, Karnataka"], ["Kodagu district | District in Karnataka, India"]],
    ["Aurangabad", ["Ajanta Caves | 2nd century BCE Buddhist cave monuments in Aurangabad district, India", "Ellora Caves | Rock-cut temples in Aurangabad district, Maharashtra, India", "Bibi Ka Maqbara | Tomb in Aurangabad, Maharashtra, India"], ["Aurangabad division | Administrative division of Maharashtra, India"]],
    ["Mahabaleshwar", ["Pratapgad | Hill fort in Satara district, Maharashtra, India", "Venna Lake | Lake in Mahabaleshwar, Maharashtra, India"], ["Panchgani | Hill station in Maharashtra, India", "Battle of Pratapgarh | 1659 battle in Maharashtra"]],
    ["Khajuraho", ["Khajuraho Group of Monuments | Hindu and Jain temples in Chhatarpur district, Madhya Pradesh, India", "Raneh Falls | Waterfall in Chhatarpur district, India"], []],
    ["Mahabalipuram", ["Shore Temple | Temple in Chengalpattu district, Tamil Nadu, India", "Descent of the Ganges (Mahabalipuram) | Monument at Mamallapuram, Chengalpattu district, India"], []],
    ["Oxford", ["Bodleian Library | Main research library of the University of Oxford", "Radcliffe Camera | Building of the University of Oxford, England", "Pitt Rivers Museum | Museum of the University of Oxford", "Christ Church Cathedral, Oxford | Cathedral of the diocese of Oxford, which consists of the counties of Oxfordshire"], ["Magdalen College, Oxford | College of the University of Oxford", "Oxford railway station | Railway station in Oxford, England"]],
    ["Cambridge", ["King's College Chapel, Cambridge | Chapel in Cambridge, England", "Fitzwilliam Museum | Art and antiquities museum of the University of Cambridge"], ["Trinity College, Cambridge | College of the University of Cambridge"]],
    ["York", ["National Railway Museum | Museum in York, England", "York Minster | Cathedral in York, England", "Clifford's Tower | Tower of York Castle, England"], ["York railway station | Railway station in North Yorkshire, England"]],
    ["Antwerp", ["Antwerpen-Centraal railway station | Railway station in Antwerp, Belgium", "Cathedral of Our Lady (Antwerp) | Cathedral in Antwerp, Belgium"], ["Spanish Fury | 1576 sack of Antwerp", "Antwerp-Berchem railway station | Railway station in Antwerp, Belgium"]],
    ["Porto", ["São Bento railway station | Railway station in Porto, Portugal", "Livraria Lello | Bookstore in Porto, Portugal", "Clérigos Church | Church in Porto District, Portugal", "Funicular dos Guindais | Funicular railway in Porto, Portugal", "Dom Luís I Bridge | Double-deck metal arch bridge in Porto, Portugal"], ["Estádio do Dragão | Football stadium in Porto, Portugal", "Metro do Porto | Light rail system in Porto, Portugal"]],
    ["Barcelona", ["Camp Nou | Football stadium in Barcelona, Spain", "Sagrada Família | Church in Barcelona, Spain", "Montjuïc Funicular | Funicular railway in Barcelona", "Gothic Quarter, Barcelona | Historic centre of the old city of Barcelona"], ["Estadi Olímpic Lluís Companys | Stadium in Barcelona, Spain", "Eixample | District of Barcelona, Spain", "Barcelona Sants railway station | Railway station in Barcelona, Spain", "2017 Barcelona attacks | Terrorist attacks in Spain"]],
    ["Chicago", ["Wrigley Field | Baseball stadium in Chicago, Illinois, US", "Willis Tower | Skyscraper in Chicago, Illinois", "Cloud Gate | Public sculpture in Chicago, Illinois"], ["Great Chicago Fire | 1871 conflagration in Chicago, Illinois", "Iroquois Theatre fire | 1903 theater fire in Chicago", "Haymarket affair | 1886 aftermath of a bombing in Chicago", "Saint Valentine's Day Massacre | 1929 murder of seven men in Chicago", "Soldier Field | Multi-purpose stadium in Chicago, Illinois"]],
    ["Boston", ["Fenway Park | Baseball stadium in Boston, Massachusetts"], ["Great Boston Fire of 1872 | Conflagration in Boston, Massachusetts", "Cocoanut Grove fire | 1942 nightclub fire in Boston", "Great Molasses Flood | 1919 industrial accident in Boston"]],
    ["San Francisco", ["San Francisco cable car system | Cable car system in San Francisco", "San Francisco Railway Museum | Railway museum in San Francisco, California", "Cable Car Museum | Museum in San Francisco, California"], ["San Francisco Ferry Building station | Ferry terminal and station in San Francisco"]],
    ["Phnom Penh", ["Tuol Sleng Genocide Museum | Museum of the genocide in Phnom Penh", "Choeung Ek | Former orchard and mass grave, now a memorial in Cambodia"], ["Cambodian genocide | 1975–1979 mass killing of Cambodians by the Khmer Rouge", "Khmer Rouge Tribunal | Court established to try Khmer Rouge leaders"]],
    ["Ho Chi Minh City and My Lai", ["War Remnants Museum | Museum in Ho Chi Minh City, Vietnam", "Saigon Central Post Office | Post office in Ho Chi Minh City", "Cu Chi tunnels | Network of tunnels in Củ Chi District, Ho Chi Minh City, Vietnam"], ["My Lai massacre | 1968 mass murder of Vietnamese civilians by US soldiers"]],
    ["Nanjing", ["Nanjing Massacre Memorial Hall | Memorial and museum in Nanjing, China", "Sun Yat-sen Mausoleum | Mausoleum in Nanjing, China"], ["Nanjing Massacre | 1937–1938 mass killing and rape by Japanese forces in China"]],
    ["Sarajevo", ["Srebrenica Genocide Memorial | Memorial and cemetery in Bosnia", "Latin Bridge | Ottoman bridge in Sarajevo, Bosnia and Herzegovina"], ["Assassination of Archduke Franz Ferdinand | 1914 murder in Sarajevo", "Srebrenica massacre | 1995 mass killing of Bosniaks in Bosnia"]],
    ["Oslo", ["Holmenkollen ski museum | Ski museum in Oslo, Norway", "Akershus Fortress | Castle in Oslo, Norway"], ["2011 Norway attacks | Two domestic terrorist attacks"]],
    ["Sydney", ["Sydney Harbour Bridge | Bridge across Sydney Harbour, Australia", "Scenic World | Tourist attraction in the Blue Mountains, Australia"], ["Lindt Cafe siege | 2014 hostage crisis in Sydney, Australia", "Central railway station, Sydney | Railway station in Sydney, Australia", "Bondi Junction stabbings | 2024 mass stabbing in Sydney"]],
    ["Dubai", ["Burj Khalifa | Skyscraper in Dubai, United Arab Emirates"], ["Dubai Metro | Rapid transit system in Dubai"]],
    ["Peshawar and others", ["Monument to the Great Fire of London | Doric column in London, England", "Lidice memorial | Memorial in the Czech Republic"], ["Peshawar school massacre | 2014 terrorist attack in Pakistan", "Triangle factory murders | Killing of three workers in 1920", "Moors murders | Killings carried out in England between 1963 and 1965", "Whitechapel murders | Series of murders in London, 1888–1891", "Peterloo Massacre | 1819 killing of protesters in Manchester, England", "Tulsa race massacre | 1921 mass violence in Tulsa, Oklahoma", "Grenfell Tower fire | 2017 fire in West London, England", "Aberfan disaster | 1966 colliery spoil tip collapse in Wales", "Scopes trial | 1925 legal case in Tennessee", "Trial of Joan of Arc | 1431 trial in Rouen", "Great Fire of Rome | AD 64 fire in Rome", "Great Fire of Smyrna | 1922 destruction of much of the city of Smyrna", "Execution of Louis XVI | 1793 public beheading in Paris", "Lidice massacre | 1942 destruction of a Czech village by Nazi forces", "Katyn massacre | 1940 mass executions of Polish officers by the Soviet NKVD", "Marikana massacre | 2012 killing of thirty-four miners by police in South Africa", "Ponary massacre | Mass murder of Jews and Poles near Vilnius"]],
    ["Names that settle it", ["Temple of Vishnu | Temple in the town of Pushkar, India", "Old Mill | Museum in a town in Bavaria", "Railway Museum, Mysore | Railway museum in Mysore, India", "Salt Flat Hotel | Hotel in Uyuni, Bolivia", "Salar de Uyuni | World's largest salt flat, in Bolivia"], ["1993 World Trade Center bombing | Truck bomb below the North Tower", "Great Chicago Fire | City burned in 1871, now a park", "Great Seattle Fire | 1889 blaze that destroyed the central business district", "Freud's flat | Former flat of Sigmund Freud", "Trams | Municipal tram company"]],
  ];

  it.each([...REAL, ...WRITTEN])("%s", (_, sights, others) => {
    const one = (s: string) => offered([both(s)]).length > 0;
    expect(sights.filter((s) => !one(s))).toEqual([]);
    expect(others.filter(one)).toEqual([]);
  });

  it("everyday places stay out, a station and a stadium too unless people come to see it", () => {
    const everyday: [string, string][] = [
      ["Chelsea, London", "District in West London, England"],
      ["La Défense", "Business district in Île-de-France, France"],
      ["Gare du Nord", "Terminal railway station in Paris, France"],
      ["London Waterloo station", "Central London terminus on the National Rail network in the United Kingdom"],
      ["Emirates Stadium", "Football stadium in Holloway, London, England"],
      ["Wembley Stadium (1923)", "Former stadium in Wembley Park, London"],
      ["6th October Bridge", "Highway bridge in Cairo, Egypt"],
      ["Bank of England", "Central bank of the United Kingdom"],
      ["Bank of America Tower (Manhattan)", "Office skyscraper in Manhattan, New York"],
      ["Great Ormond Street Hospital", "Children's hospital in London, England"],
      ["Mo-Ark Baptist Academy", "Historic school building in Arkansas, United States"],
      ["1 Pace Plaza", "Building at Pace University in New York City"],
      ["Cairo International Airport", "International airport in Egypt"],
      ["Argenteuil", "Subprefecture and commune in Île-de-France, France"],
      ["Thun", "Town and municipality in Bern, Switzerland"],
      ["Vanxim", "Island and Village in Goa, India"],
      ["Mürren", "Mountain village in Switzerland"],
      ["Alexandria Hyphasis", "Fortress on the west bank of the Hyphasis (Beas) river"],
    ];
    expect(offered(everyday)).toEqual([]);
  });
});
