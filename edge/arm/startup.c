/*
 * Minimal Cortex-M4F start-up: vector table, .data copy, .bss clear, FPU on, then main().
 * Also a stack high-water probe: the free stack is filled with a pattern before main runs,
 * and eps_stack_used() reports how deep the stack has reached since.
 */
#include <stdint.h>
#include <string.h>

extern uint32_t _sidata, _sdata, _edata, _sbss, _ebss, _estack, _stack_limit;
extern int main(void);
#ifdef SEMIHOSTING
extern void exit(int);
extern void initialise_monitor_handles(void);
#endif

#define STACK_FILL 0xA5A5A5A5u
#define SCB_CPACR (*(volatile uint32_t *)0xE000ED88u)

void Reset_Handler(void);
void Default_Handler(void);

__attribute__((naked, noreturn)) void Default_Handler(void) {
    for (;;) {
    }
}

__attribute__((section(".isr_vector"), used)) const void *const vector_table[16] = {
    &_estack,        Reset_Handler,   Default_Handler, Default_Handler, Default_Handler,
    Default_Handler, Default_Handler, 0,               0,               0,
    0,               Default_Handler, Default_Handler, 0,               Default_Handler,
    Default_Handler,
};

/* newlib's init/fini arrays call these; with -nostartfiles nothing else provides them. */
void _init(void) {}
void _fini(void) {}

uint32_t eps_stack_used(void) {
    const uint32_t *p = &_stack_limit;
    while (p < &_estack && *p == STACK_FILL) p++;
    return (uint32_t)((uintptr_t)&_estack - (uintptr_t)p);
}

__attribute__((noreturn)) void Reset_Handler(void) {
    SCB_CPACR |= (0xFu << 20); /* CP10 and CP11: full access to the FPU */
    __asm volatile("dsb\n isb");
    memcpy(&_sdata, &_sidata, (size_t)((uintptr_t)&_edata - (uintptr_t)&_sdata));
    memset(&_sbss, 0, (size_t)((uintptr_t)&_ebss - (uintptr_t)&_sbss));
    /* Paint the stack below the current frame (keep 64 bytes for this function). */
    uint32_t *sp;
    __asm volatile("mov %0, sp" : "=r"(sp));
    for (uint32_t *p = &_stack_limit; p < sp - 16; p++) *p = STACK_FILL;
#ifdef SEMIHOSTING
    initialise_monitor_handles();
    exit(main()); /* reports the result to QEMU */
#else
    (void)main(); /* firmware: main never returns; no exit() keeps stdio out of the image */
#endif
    for (;;) {
    }
}
