#pragma once
#include "motion.h"

namespace crab {
constexpr uint32_t pcaOscillatorHz = 25000000;
constexpr uint32_t pcaFrameHz = 50;
constexpr uint8_t pcaDivider =
    (pcaOscillatorHz + pcaFrameHz * 2048) / (pcaFrameHz * 4096) - 1;
constexpr std::size_t pcaChannels = 16;
using ChannelRegisters = std::array<uint8_t, 4>;
using PcaRegisters = std::array<uint8_t, 4 * pcaChannels>;

inline void keepOnlyChannel(PulseFrame& frame, std::size_t channel) {
  for (std::size_t i = 0; i < frame.size(); ++i) {
    if (i != channel) frame[i] = 0;
  }
}

inline bool encodeChannel(uint16_t pulseUs, ChannelRegisters& registers) {
  registers = {{0, 0, 0, 0x10}};
  if (pulseUs == 0) return true;
  const uint32_t ticks = (uint32_t(pulseUs) * (pcaOscillatorHz / 1000000) +
                          (pcaDivider + 1) / 2) / (pcaDivider + 1);
  if (ticks == 0 || ticks > 4095) return false;
  registers = {{0, 0, uint8_t(ticks), uint8_t(ticks >> 8)}};
  return true;
}

inline bool encodeFrame(const PulseFrame& frame, PcaRegisters& output) {
  PcaRegisters candidate{};
  for (std::size_t channel = 0; channel < pcaChannels; ++channel) {
    ChannelRegisters registers;
    if (!encodeChannel(channel < frame.size() ? frame[channel] : 0, registers)) return false;
    for (std::size_t i = 0; i < registers.size(); ++i) {
      candidate[channel * registers.size() + i] = registers[i];
    }
  }
  output = candidate;
  return true;
}
}
