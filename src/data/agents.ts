export type Agent = {
  slug: string;
  name: string;
  role: string;
  image: string;
  bio: string;
  phone?: string;
  email?: string;
  license?: string;
  specialties?: string[];
};

export const agents: Agent[] = [
  {
    slug: "alejandro-gamboa",
    name: "Alejandro Gamboa",
    role: "Texas REALTOR® & New Mexico Broker",
    image: "/agents/alejandro-headshot.png",
    bio: "I specialize in helping clients buy and sell luxury homes, while also proudly serving military families, veterans, and first responders looking to buy, build, or sell near Fort Bliss. I serve the entire El Paso and Las Cruces community with the same integrity, discipline, and dedication I brought to every post I’ve held.",
    license:
      "U.S. Navy Veteran • Retired El Paso County Police Officer • Home Builder • REALTOR®",
    specialties: [
      "Luxury real estate",
      "Military relocation",
      "New construction",
      "Residential real estate",
    ],
  },
  {
    slug: "jorge-gamboa-jr",
    name: "Jorge Gamboa Jr.",
    role: "Texas REALTOR®",
    image: "/agents/Jr-headshot.png",
    bio: "Jorge is a dedicated real estate professional who helps clients confidently navigate the home-buying and selling process. He brings a responsive, knowledgeable, and personalized approach to every transaction.",
    specialties: [
      "Residential real estate",
      "Buyer representation",
      "Seller representation",
    ],
  },
  {
    slug: "jorge-gamboa",
    name: "Jorge Gamboa",
    role: "Texas REALTOR®",
    image: "/agents/jorge-headshot.png",
    bio: "Jorge is a dedicated real estate professional with a passion for helping clients find the right home. He provides knowledgeable guidance, responsive communication, and personalized service throughout every transaction.",
    specialties: [
      "Residential real estate",
      "Buyer representation",
      "Seller representation",
    ],
  },
  {
    slug: "begona-gomez",
    name: "Begoña Gomez",
    role: "Texas REALTOR®",
    image: "/agents/begona-headshot.png",
    bio: "Begoña is a dedicated real estate professional with a passion for helping clients find the right home. She brings a knowledgeable, responsive, and personalized approach to every transaction.",
    specialties: [
      "Residential real estate",
      "Buyer representation",
      "Seller representation",
    ],
  },
  {
    slug: "abril-hernandez",
    name: "Abril Hernandez",
    role: "Texas REALTOR® | Bachelor’s Degree in Law",
    image: "/agents/Abril-headshot.png",
    bio: "Abril Hernandez is a dedicated Texas REALTOR® with a Bachelor’s Degree in Law from Mexico. Her legal background brings strong negotiation skills, attention to detail, and professionalism to every transaction. Passionate about helping clients achieve their real estate goals, Abril provides personalized service built on trust, integrity, and clear communication. Proudly serving El Paso, Pecos, Midland, and Odessa, she is committed to making every buying or selling experience smooth and successful.",
    specialties: [
      "Residential real estate",
      "Buyer representation",
      "Seller representation",
    ]   
  },
  {
    slug: "julieta-escobar",
    name: "Julieta Escobar",
    role: "Texas REALTOR\u00AE & New Mexico REALTOR\u00AE",
    image: "/agents/julieta-headshot.png",
    bio: "Julieta Escobar is a Texas and New Mexico REALTOR\u00AE serving El Paso, Pecos, Midland, and Odessa in Texas, as well as Do\u00F1a Ana County and Otero County in New Mexico.",
    phone: "(915) 443-0556",
  },
];
export function getAgentBySlug(slug: string): Agent | undefined {
  return agents.find((agent) => agent.slug === slug);
}