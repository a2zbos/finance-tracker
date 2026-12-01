"use client";

import { motion, type HTMLMotionProps } from "motion/react";

/** Staggered reveal for page sections. Subtle: no overshoot on data UI. */
export function Stagger({ children, className, ...p }: HTMLMotionProps<"div">) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.05 } } }}
      {...p}
    >
      {children}
    </motion.div>
  );
}

export function Item({ children, className, ...p }: HTMLMotionProps<"div">) {
  return (
    <motion.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 12 },
        show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } },
      }}
      {...p}
    >
      {children}
    </motion.div>
  );
}
