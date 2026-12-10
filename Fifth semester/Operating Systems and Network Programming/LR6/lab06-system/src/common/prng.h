/* prng.h - deterministic SplitMix64 generator (same algorithm in the Python scripts). */
#ifndef PRNG_H
#define PRNG_H
#include <cstdint>
#include <vector>
#include <cstddef>

struct SplitMix64 {
    uint64_t state;
    explicit SplitMix64(uint64_t seed) : state(seed) {}
    uint64_t next() {
        uint64_t z = (state += 0x9E3779B97F4A7C15ULL);
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
        return z ^ (z >> 31);
    }
    /* uniform double in [0,1) with 53 random bits */
    double unit() { return (double)(next() >> 11) * (1.0 / 9007199254740992.0); }
};

/* Array of n values in [-1000, 1000). Arrays for the same seed are prefixes
 * of each other, so n=100 is the beginning of n=1000 and n=10000. */
inline std::vector<double> MakeDataset(uint64_t seed, size_t n)
{
    SplitMix64 g(seed);
    std::vector<double> v(n);
    for (size_t i = 0; i < n; ++i) v[i] = -1000.0 + 2000.0 * g.unit();
    return v;
}
#endif
