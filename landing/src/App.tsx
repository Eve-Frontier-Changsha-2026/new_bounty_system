import { motion } from 'framer-motion';
import { Skull, Link2, ShieldCheck } from 'lucide-react';

// Reusable scroll animation wrapper
const FadeSection = ({ children, className = "" }: { children: React.ReactNode, className?: string }) => (
  <motion.section
    initial={{ opacity: 0 }}
    whileInView={{ opacity: 1 }}
    viewport={{ once: false, amount: 0.3 }}
    transition={{ duration: 0.8, ease: "easeInOut" }}
    className={`min-h-screen flex flex-col items-center justify-center relative ${className}`}
  >
    {children}
  </motion.section>
);

export default function App() {
  return (
    <div className="bg-[#050505] text-[#f4f1ea] selection:bg-[#cc0000] selection:text-white">
      {/* Global CSS Grit */}
      <div className="grit-overlay pointer-events-none fixed inset-0 z-50 mix-blend-multiply opacity-30"></div>

      {/* SECTION 1: HERO - THE OUTLAW */}
      <FadeSection className="rdr-bg-red overflow-hidden border-b-8 border-[#050505]">
        {/* Silhouette Background blending scifi with western */}
        <div 
          className="absolute inset-0 bg-cover bg-center opacity-60 mix-blend-multiply"
          style={{ backgroundImage: "url('https://images.unsplash.com/photo-1462331940025-496dfbfc7564?q=80&w=2000&auto=format&fit=crop')" }}
        ></div>
        
        <div className="relative z-10 text-center px-4 max-w-6xl mx-auto flex flex-col items-center">
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 1.5, ease: "easeOut" }}
          >
            <h1 className="font-rye text-6xl md:text-8xl lg:text-[9rem] text-[#050505] mb-2 leading-none drop-shadow-2xl">
              FRONTIER <br /> JUSTICE
            </h1>
            <div className="h-1 w-full bg-[#050505] my-6"></div>
            <p className="font-teko text-3xl md:text-5xl text-[#050505] tracking-widest drop-shadow-md">
              THE WILD WEST OF THE COSMOS
            </p>
          </motion.div>
        </div>

        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center">
          <p className="font-teko text-xl text-[#050505] mb-2">SCROLL TO DISCOVER</p>
          <div className="w-0.5 h-16 bg-[#050505] animate-pulse"></div>
        </div>
      </FadeSection>

      {/* SECTION 2: THE NARRATIVE */}
      <FadeSection className="bg-[#050505] relative py-20 px-4 border-b border-[#222]">
        <div className="max-w-5xl mx-auto grid md:grid-cols-2 gap-12 items-center">
          <div className="space-y-6">
            <h2 className="font-rye text-5xl md:text-7xl text-[#f4f1ea]">LAWLESS <br/><span className="text-[#cc0000]">SPACE</span></h2>
            <div className="w-16 h-1 bg-[#cc0000]"></div>
            <p className="font-inter text-lg md:text-xl text-gray-400 leading-relaxed font-semibold">
              In the outer rings of EVE Frontier, there is no centralized authority. No police. No guarantees. 
            </p>
            <p className="font-inter text-md md:text-lg text-gray-500 leading-relaxed">
              When someone steals your cargo or destroys your fleet, you don't call the authorities. You set a price. The Frontier Justice Bounty Board is a 100% decentralized, trustless ledger of vengeance.
            </p>
          </div>
          <div className="relative">
             <div className="rdr-border p-2 bg-[#111]">
               <img 
                 src="https://images.unsplash.com/photo-1614730321146-b6fa6a46bcb4?q=80&w=1000&auto=format&fit=crop" 
                 alt="Space Frontier" 
                 className="w-full h-auto grayscale contrast-150 opacity-80"
               />
             </div>
          </div>
        </div>
      </FadeSection>

      {/* SECTION 3: THE WANTED BOARD */}
      <FadeSection className="rdr-bg-parchment relative py-20 px-4 border-b-8 border-[#050505]">
        <div className="max-w-6xl mx-auto text-center w-full">
          <h2 className="font-rye text-6xl md:text-8xl text-[#050505] mb-4">WANTED</h2>
          <p className="font-teko text-4xl text-[#cc0000] mb-12">DEAD OR ALIVE</p>
          
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8 text-[#050505]">
            {[1, 2, 3].map((item) => (
              <div key={item} className="border-4 border-[#050505] p-6 relative bg-[#eee8dc] shadow-2xl hover:-translate-y-2 transition-transform duration-300">
                <div className="absolute top-2 left-2 right-2 bottom-2 border border-[#050505] opacity-20 pointer-events-none"></div>
                <div className="w-full h-48 bg-[#050505] flex items-center justify-center mb-6 overflow-hidden relative">
                   {/* Placeholder Silhouette */}
                   <div className="w-32 h-32 bg-[#f4f1ea] rounded-full opacity-5"></div>
                   <div className="absolute inset-0 bg-red-900 mix-blend-overlay opacity-50"></div>
                </div>
                <h3 className="font-rye text-2xl mb-2 uppercase">REVE{item}NT PILOT</h3>
                <div className="h-0.5 w-full bg-[#050505] mb-4 opacity-30"></div>
                <p className="font-teko text-3xl font-bold text-[#cc0000] mb-4">REWARD: {item * 5000} HUNT</p>
                <button className="w-full bg-[#050505] text-[#f4f1ea] font-teko text-2xl py-2 hover:bg-[#cc0000] transition-colors">
                  PROVE KILL
                </button>
              </div>
            ))}
          </div>
        </div>
      </FadeSection>

      {/* SECTION 4: THE ARSENAL */}
      <FadeSection className="bg-[#050505] relative py-20 px-4 border-b border-[#222]">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="font-rye text-5xl md:text-7xl text-[#f4f1ea] mb-4">THE ARSENAL</h2>
            <div className="h-1 w-24 bg-[#cc0000] mx-auto"></div>
          </div>

          <div className="grid md:grid-cols-3 gap-12">
            {[
              {
                icon: <Link2 className="w-12 h-12 text-[#cc0000]" />,
                title: "100% ON-CHAIN",
                desc: "Every single bounty is locked securely in Sui smart contracts. No human middlemen. Pure mathematics."
              },
              {
                icon: <ShieldCheck className="w-12 h-12 text-[#cc0000]" />,
                title: "TRUSTLESS VERIFICATION",
                desc: "Cryptographic killmail matching strictly ensures that only the true hunter who pulls the trigger claims the gold."
              },
              {
                icon: <Skull className="w-12 h-12 text-[#cc0000]" />,
                title: "AUTONOMOUS INDEXER",
                desc: "Our custom blockchain watchtower never sleeps, syncing kills 24/7 across the Frontier to update the board."
              }
            ].map((feature, i) => (
              <div key={i} className="rdr-border p-8 bg-[#0a0a0a] hover:bg-[#111] transition-colors duration-300">
                <div className="mb-6 inline-block p-4 bg-[#050505] border border-[#222]">
                  {feature.icon}
                </div>
                <h3 className="font-rye text-2xl text-[#f4f1ea] mb-4">{feature.title}</h3>
                <p className="font-inter text-gray-400 leading-relaxed">
                  {feature.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </FadeSection>

      {/* SECTION 5: THE SALOON (VIDEO DEMO) */}
      <FadeSection className="bg-[#111] relative py-24 px-4">
        <div className="max-w-5xl mx-auto w-full text-center">
          <h2 className="font-rye text-5xl md:text-7xl text-[#f4f1ea] mb-4">WITNESS IT</h2>
          <p className="font-teko text-3xl text-gray-500 mb-12">THE SYSTEM IN ACTION</p>
          
          <div className="relative w-full aspect-video bg-[#000] rdr-border shadow-2xl">
            {/* The actual video player placed directly on the page at the end */}
            <video 
              src="/demo.MOV" 
              controls 
              className="w-full h-full object-cover"
              poster="https://images.unsplash.com/photo-1614730321146-b6fa6a46bcb4?q=80&w=1000&auto=format&fit=crop"
            >
              Your browser does not support the video tag.
            </video>
          </div>
        </div>
      </FadeSection>

      {/* Footer */}
      <footer className="relative bg-[#050505] py-12 text-center border-t border-[#1a1a1a]">
        <p className="font-teko text-2xl text-gray-600 tracking-widest">
          EVE FRONTIER BOUNTY DAPP &copy; {new Date().getFullYear()}
        </p>
      </footer>

    </div>
  );
}
