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
