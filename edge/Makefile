# EPS-TFT on CMSIS-DSP. See README.md.
#
#   make fetch                 # CMSIS-DSP and CMSIS 6 at pinned tags, into third_party/
#   make test                  # host build: C vs PyTorch on generated/eps_tft_cases.h
#   make arm-size              # nRF52832 firmware build (Cortex-M4F): flash and RAM
#   make qemu-test             # the parity cases on an emulated Cortex-M4F (QEMU mps2-an386)
#
# generated/ comes from glucorag-export-c (GEN=... to use another directory).

CMSIS_DSP_TAG ?= v1.18.0
CMSIS_6_TAG ?= v6.4.0
THIRD_PARTY ?= third_party
CMSIS_DSP ?= $(THIRD_PARTY)/CMSIS-DSP
CMSIS_CORE ?= $(THIRD_PARTY)/CMSIS_6/CMSIS/Core/Include
GEN ?= generated
BUILD ?= build

# Only the CMSIS-DSP kernels the model calls.
DSP_SRC := \
	MatrixFunctions/arm_mat_init_f32.c \
	MatrixFunctions/arm_mat_vec_mult_f32.c \
	BasicMathFunctions/arm_add_f32.c \
	BasicMathFunctions/arm_mult_f32.c \
	BasicMathFunctions/arm_scale_f32.c \
	BasicMathFunctions/arm_offset_f32.c \
	BasicMathFunctions/arm_dot_prod_f32.c \
	StatisticsFunctions/arm_mean_f32.c \
	StatisticsFunctions/arm_power_f32.c \
	StatisticsFunctions/arm_max_f32.c
DSP_FILES := $(addprefix $(CMSIS_DSP)/Source/,$(DSP_SRC))
MODEL_SRC := src/eps_tft.c $(GEN)/eps_tft_model.c
INCLUDES := -Iinclude -I$(GEN) -I$(CMSIS_DSP)/Include -I$(CMSIS_DSP)/PrivateInclude -I$(CMSIS_CORE)
WARN := -Wall -Wextra -Wno-unused-parameter

# Host ---------------------------------------------------------------------------------------
CC ?= cc
# __GNUC_PYTHON__ is CMSIS-DSP's switch for a host build without CMSIS-Core (plain C kernels).
HOST_CFLAGS := -std=c11 -O2 $(WARN) -ffp-contract=off -D__GNUC_PYTHON__

$(BUILD)/host/parity: $(MODEL_SRC) test/parity.c $(GEN)/eps_tft_cases.h include/eps_tft.h
	@mkdir -p $(@D)
	$(CC) $(HOST_CFLAGS) $(INCLUDES) $(MODEL_SRC) test/parity.c $(DSP_FILES) -lm -o $@

test: $(BUILD)/host/parity
	$(abspath $<)

# Cortex-M4F ---------------------------------------------------------------------------------
ARM_CC ?= arm-none-eabi-gcc
ARM_SIZE ?= arm-none-eabi-size
ARM_ARCH := -mcpu=cortex-m4 -mthumb -mfpu=fpv4-sp-d16 -mfloat-abi=hard
ARM_CFLAGS := -std=c11 -O2 $(WARN) $(ARM_ARCH) -ffunction-sections -fdata-sections \
	-fsingle-precision-constant -DARM_MATH_CM4 -D__FPU_PRESENT=1 -fstack-usage
ARM_LDFLAGS := $(ARM_ARCH) -nostartfiles -Wl,--gc-sections -Wl,--print-memory-usage

$(BUILD)/nrf52832/firmware.elf: $(MODEL_SRC) arm/firmware.c arm/startup.c arm/nrf52832.ld
	@mkdir -p $(@D)
	$(ARM_CC) $(ARM_CFLAGS) $(INCLUDES) $(MODEL_SRC) arm/firmware.c arm/startup.c $(DSP_FILES) \
		$(ARM_LDFLAGS) --specs=nano.specs --specs=nosys.specs -Tarm/nrf52832.ld \
		-Wl,-Map,$(BUILD)/nrf52832/firmware.map -lm -o $@

arm-size: $(BUILD)/nrf52832/firmware.elf
	$(ARM_SIZE) -A $< | grep -E '^(section|\.isr_vector|\.text|\.rodata|\.data|\.bss|Total)'
	$(ARM_SIZE) $<

$(BUILD)/qemu/parity.elf: $(MODEL_SRC) test/parity.c arm/startup.c arm/mps2_an386.ld $(GEN)/eps_tft_cases.h
	@mkdir -p $(@D)
	$(ARM_CC) $(ARM_CFLAGS) -DEPS_TFT_ARM -DSEMIHOSTING $(INCLUDES) $(MODEL_SRC) test/parity.c \
		arm/startup.c $(DSP_FILES) $(ARM_LDFLAGS) --specs=rdimon.specs -Tarm/mps2_an386.ld \
		-lm -o $@

qemu-test: $(BUILD)/qemu/parity.elf
	qemu-system-arm -M mps2-an386 -nographic -monitor none -serial none \
		-semihosting-config enable=on,target=native -kernel $< | tee $(BUILD)/qemu/parity.txt
	grep -q '^PASS' $(BUILD)/qemu/parity.txt

# Dependencies -------------------------------------------------------------------------------
fetch:
	@mkdir -p $(THIRD_PARTY)
	test -d $(THIRD_PARTY)/CMSIS-DSP || git clone --depth 1 --branch $(CMSIS_DSP_TAG) \
		https://github.com/ARM-software/CMSIS-DSP.git $(THIRD_PARTY)/CMSIS-DSP
	test -d $(THIRD_PARTY)/CMSIS_6 || git clone --depth 1 --branch $(CMSIS_6_TAG) \
		https://github.com/ARM-software/CMSIS_6.git $(THIRD_PARTY)/CMSIS_6

clean:
	rm -rf $(BUILD)

.PHONY: test arm-size qemu-test fetch clean
